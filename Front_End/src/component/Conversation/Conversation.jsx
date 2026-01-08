import React from "react";

const Conversation = ({ conversation, currentUserId, onClick, doctors }) => {
  // Find the other user
  const otherUserId = conversation.members?.find(id => id !== currentUserId);
  const otherUser = doctors?.find(d => d._id === otherUserId);

  if (!otherUser) {
    return null; // Don't render if we can't find the other user
  }

  const name = `Dr. ${otherUser.name}`;
  const imageUrl = otherUser.ImgUrl || "/default-avatar.png";
  const lastMessage = conversation.lastMessage;

  // Check if the last message was sent by the other user (unread)
  const isUnread = lastMessage?.sender && lastMessage.sender !== currentUserId;

  return (
    <div
      onClick={onClick}
      className="flex items-center p-3 rounded-lg cursor-pointer transition-all duration-200 hover:bg-gray-100"
    >
      <img
        src={imageUrl}
        alt={name}
        className="w-12 h-12 rounded-full object-cover mr-3"
      />
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-baseline">
          <p className="font-semibold text-gray-800 truncate">{name}</p>
        </div>
        {lastMessage?.text && (
          <p
            className={`text-sm truncate ${
              isUnread ? "font-bold text-black" : "text-gray-500"
            }`}
          >
            {lastMessage.sender === currentUserId && "You: "}
            {lastMessage.text}
          </p>
        )}
      </div>
      {isUnread && (
        <div className="w-2 h-2 bg-blue-600 rounded-full ml-2" />
      )}
    </div>
  );
};

export default Conversation;