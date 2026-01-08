import { useEffect, useState, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import Conversation from "../../../component/Conversation/Conversation";
import Message from "../../../component/Message/Message";
import { io } from 'socket.io-client';
import { fetchPublicDoctors } from "@/store/slices/doctorSlice";
import { fetchMYData } from "@/store/slices/userSlice";
import { selectPublicDoctors } from "@/store/selectors/doctorSelectors";
import { selectMyDetails } from "@/store/selectors/userSelectors";
import { Menu, X, Send } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export default function Messenger() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState([]);
  const [selectedConv, setSelectedConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [receiverId, setReceiverId] = useState(null);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  
  const socket = useRef(null);
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  const dispatch = useDispatch();
  const doctors = useSelector(selectPublicDoctors);
  const myDetails = useSelector(selectMyDetails);
  const myId = myDetails?._id;
  
  // Get API URL from environment variables
  const API_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5050";
  
  // Extract WebSocket URL from API URL
  const getSocketUrl = () => {
    // If API_URL is like "http://localhost:5050" or "https://api.example.com"
    // Convert to WebSocket URL
    const url = new URL(API_URL);
    const protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${url.host}`;
  };

  const SOCKET_URL = getSocketUrl();

  // Fetch user data and doctors
  useEffect(() => {
    dispatch(fetchMYData());
    dispatch(fetchPublicDoctors({ page: 1 }));
  }, [dispatch]);

  // Initialize socket connection
  useEffect(() => {
    if (!socket.current) {
      socket.current = io(SOCKET_URL);
      console.log("🔌 Socket.IO connecting to:", SOCKET_URL);
    }

    return () => {
      if (socket.current) {
        socket.current.disconnect();
      }
    };
  }, [SOCKET_URL]);

  // Register user with Socket.IO
  useEffect(() => {
    if (!myId || !socket.current) return;

    socket.current.emit("addUser", myId);
    console.log("✅ User registered:", myId);

    const onMessage = (data) => {
      console.log("📨 Message received:", data);
      
      // Only add message if it belongs to current conversation
      setMessages((prev) => {
        // Avoid duplicates
        const exists = prev.some(m => 
          m.sender === data.senderId && 
          m.text === data.text && 
          Math.abs(new Date(m.createdAt) - Date.now()) < 2000
        );
        
        if (exists) return prev;
        
        return [...prev, {
          sender: data.senderId,
          text: data.text,
          createdAt: Date.now(),
        }];
      });

      // Update conversation list with new message
      setConversations(prev => 
        prev.map(conv => 
          conv.members.includes(data.senderId)
            ? { ...conv, lastMessage: { text: data.text, sender: data.senderId } }
            : conv
        )
      );
    };

    socket.current.on("getMessage", onMessage);

    return () => {
      socket.current.off("getMessage", onMessage);
    };
  }, [myId]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load conversations
  useEffect(() => {
    if (!myId) return;

    const loadConversations = async () => {
      setLoadingConversations(true);
      try {
        const res = await fetch(`${API_URL}/conversation/${myId}`, {
          method: 'GET',
          credentials: 'include',
        });
        if (!res.ok) throw new Error("Failed to load conversations");
        const data = await res.json();
        setConversations(data);
      } catch (err) {
        console.error("❌ Load conversations error:", err);
      } finally {
        setLoadingConversations(false);
      }
    };

    loadConversations();
  }, [myId, API_URL]);

  // Open conversation
  const openConversation = async (conv) => {
    if (!conv || !Array.isArray(conv.members)) {
      console.error("❌ Invalid conversation:", conv);
      return;
    }

    setSelectedConv(conv);
    setLoadingMessages(true);
    
    const otherUserId = conv.members.find((id) => id !== myId);
    if (!otherUserId) {
      console.error("❌ No other user found");
      return;
    }
    
    setReceiverId(otherUserId);

    try {
      const res = await fetch(`${API_URL}/message/${conv._id}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) throw new Error("Failed to load messages");
      const messagesData = await res.json();
      setMessages(messagesData);
    } catch (err) {
      console.error("❌ Load messages error:", err);
    } finally {
      setLoadingMessages(false);
    }
  };

  // Send message
  const sendMessage = async () => {
    if (!newMessage.trim() || !selectedConv) return;

    const body = {
      conversationId: selectedConv._id,
      sender: myId,
      text: newMessage.trim(),
    };

    // Optimistically add message to UI
    const tempMessage = {
      sender: myId,
      text: newMessage.trim(),
      createdAt: Date.now(),
      _id: `temp-${Date.now()}`,
    };
    
    setMessages(prev => [...prev, tempMessage]);
    setNewMessage("");
    
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    try {
      const res = await fetch(`${API_URL}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: 'include',
      });
      
      if (!res.ok) throw new Error("Failed to send message");
      const saved = await res.json();
      
      // Replace temp message with real one
      setMessages(prev => 
        prev.map(m => m._id === tempMessage._id ? saved : m)
      );

      // Update conversation list
      setConversations(prev =>
        prev.map(c =>
          c._id === selectedConv._id
            ? { ...c, lastMessage: { text: saved.text, sender: myId } }
            : c
        )
      );

      // Emit socket event
      socket.current.emit("sendMessage", {
        senderId: myId,
        receiverId,
        text: body.text,
      });
    } catch (err) {
      console.error("❌ Send message error:", err);
      // Remove temp message on error
      setMessages(prev => prev.filter(m => m._id !== tempMessage._id));
    }
  };

  // Handle Enter key to send
  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Start chat with doctor
  const startChat = async (doctorId) => {
    const existing = conversations.find((c) => 
      c.members && c.members.includes(doctorId)
    );
    
    if (existing) return openConversation(existing);

    if (!myId || !doctorId) {
      console.error("❌ User ID or Doctor ID is undefined");
      return;
    }

    try {
      const res = await fetch(`${API_URL}/conversation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ senderId: myId, receiverId: doctorId }),
        credentials: 'include',
      });
      
      if (!res.ok) throw new Error("Failed to create conversation");
      const newConv = await res.json();

      if (newConv && newConv.data) {
        setConversations((c) => [newConv.data, ...c]);
        openConversation(newConv.data);
      }
    } catch (err) {
      console.error("❌ Create conversation error:", err);
    }
  };

  // Filter doctors
  const matches = search
    ? doctors.filter((d) =>
        [d.name, d.specialization, d.city].some((field) =>
          field?.toLowerCase().includes(search.toLowerCase())
        )
      )
    : [];

  return (
    <div className="relative flex h-screen bg-gradient-to-br from-[#f5f7fa] to-[#e6ecf3] text-sm overflow-hidden">
      {/* Mobile hamburger */}
      <button
        onClick={() => setSidebarOpen(true)}
        className="fixed top-4 left-4 z-40 h-12 w-12 flex items-center justify-center bg-white rounded-lg shadow-md sm:hidden"
      >
        <Menu className="w-6 h-6 text-gray-600" />
      </button>

      {/* Overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/20 backdrop-blur-sm sm:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-50 h-full w-80 bg-white border-r shadow-lg p-4
        transition-transform duration-300 sm:static sm:shadow-none
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} sm:translate-x-0`}
      >
        {/* Close button */}
        <button
          className="sm:hidden mb-4 ml-auto flex"
          onClick={() => setSidebarOpen(false)}
        >
          <X className="w-5 h-5 text-gray-500" />
        </button>

        <h2 className="text-xl font-bold mb-4 text-gray-800">Messages</h2>

        {/* Search */}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search doctors..."
          className="w-full px-4 py-2 mb-4 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        {/* Search results */}
        <div className="mb-4">
          <AnimatePresence mode="popLayout">
            {search && matches.map((doc, index) => (
              <motion.button
                key={doc._id}
                onClick={() => {
                  startChat(doc._id);
                  setSearch("");
                  setSidebarOpen(false);
                }}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
                className="w-full flex items-center p-3 mb-2 bg-gray-50 rounded-lg hover:bg-gray-100 transition"
              >
                <img
                  src={doc.ImgUrl}
                  alt={doc.name}
                  className="w-12 h-12 rounded-full mr-3 object-cover"
                />
                <div className="text-left">
                  <p className="font-semibold text-gray-800">{doc.name}</p>
                  <p className="text-xs text-gray-500">
                    {doc.specialization} • {doc.city}
                  </p>
                </div>
              </motion.button>
            ))}

            {search && matches.length === 0 && (
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-sm text-gray-400 text-center py-4"
              >
                No doctors found
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Conversations */}
        <div className="space-y-2 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 250px)' }}>
          {loadingConversations ? (
            <p className="text-center text-gray-400 py-4">Loading...</p>
          ) : conversations.length === 0 ? (
            <p className="text-center text-gray-400 py-4">No conversations yet</p>
          ) : (
            conversations.map((c) => (
              <Conversation
                key={c._id}
                conversation={c}
                currentUserId={myId}
                doctors={doctors}
                patients={[]}
                onClick={() => {
                  openConversation(c);
                  setSidebarOpen(false);
                }}
              />
            ))
          )}
        </div>
      </aside>

      {/* Chat area */}
      <main className="flex-1 flex flex-col sm:ml-0">
        {selectedConv ? (
          <>
            {/* Messages */}
            <div className="flex-1 bg-white p-6 overflow-y-auto">
              {loadingMessages ? (
                <div className="flex justify-center items-center h-full">
                  <p className="text-gray-400">Loading messages...</p>
                </div>
              ) : messages.length === 0 ? (
                <div className="flex justify-center items-center h-full">
                  <p className="text-gray-400">No messages yet. Start the conversation!</p>
                </div>
              ) : (
                <>
                  {messages.map((m, i) => (
                    <Message
                      key={m._id || i}
                      own={m.sender === myId}
                      text={m.text}
                      createdAt={m.createdAt}
                    />
                  ))}
                  {/* Scroll anchor */}
                  <div ref={bottomRef} />
                </>
              )}
            </div>

            {/* Input */}
            <div className="bg-white border-t p-4">
              <div className="flex gap-3 items-end">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={newMessage}
                  onChange={(e) => {
                    setNewMessage(e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = `${e.target.scrollHeight}px`;
                  }}
                  onKeyPress={handleKeyPress}
                  placeholder="Type a message..."
                  className="flex-1 px-4 py-3 border border-gray-300 rounded-lg resize-none max-h-32 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  onClick={sendMessage}
                  disabled={!newMessage.trim()}
                  className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center bg-white">
            <div className="text-center">
              <p className="text-2xl font-semibold text-gray-800 mb-2">
                Welcome to Messages
              </p>
              <p className="text-gray-500">
                Select a conversation or search for a doctor to start chatting
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}