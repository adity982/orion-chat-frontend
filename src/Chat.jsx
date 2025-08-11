import React, { useEffect, useState, useRef } from 'react';
import io from 'socket.io-client';
// In a real project, you would install this with npm/yarn.
// For now, we'll load it from a CDN.
import JSEncrypt from 'jsencrypt';

const Chat = ({ token }) => {
  // State variables to manage the component's data
  const [socket, setSocket] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [activeChatUserId, setActiveChatUserId] = useState(null);
  const [messages, setMessages] = useState({}); // Stores DECRYPTED messages
  const [currentMessage, setCurrentMessage] = useState('');
  
  // Refs for persistent data that doesn't trigger re-renders
  const currentUserId = useRef(null);
  const chatBoxRef = useRef(null);
  // *** NEW: Refs for cryptography ***
  const keys = useRef(null); // To store our own public/private key pair
  const publicKeys = useRef({}); // To store other users' public keys

  useEffect(() => {
    // === 1. SETUP CRYPTOGRAPHY & USER ID ===
    // Generate our key pair as soon as the component loads.
    const crypt = new JSEncrypt({ default_key_size: 2048 });
    keys.current = {
      privateKey: crypt.getPrivateKey(),
      publicKey: crypt.getPublicKey(),
    };
    console.log("Generated Key Pair. Private key is kept secret.");

    // Decode the JWT to get the current user's ID
    try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        currentUserId.current = payload.user.id;
    } catch (e) {
        console.error("Failed to decode token:", e);
        return;
    }

    // === 2. ESTABLISH SOCKET CONNECTION ===
    const newSocket = io('http://localhost:3002', {
      auth: { token },
    });
    setSocket(newSocket);

    // === 3. SOCKET EVENT HANDLERS ===
    const handleConnect = () => {
      console.log('Socket connected! Publishing public key...');
      // Tell the server our public key so others can fetch it
      newSocket.emit('publish_key', { publicKey: keys.current.publicKey });
      newSocket.emit('get_online_users');
    };

    const handleOnlineUsers = (users) => {
      setOnlineUsers(users.filter(id => id !== currentUserId.current));
      // Ask for the public keys of all online users
      newSocket.emit('get_public_keys', { userIds: users });
    };

    // *** NEW: Listener for receiving public keys ***
    const handleReceivePublicKeys = (receivedKeys) => {
        console.log("Received public keys for other users:", receivedKeys);
        publicKeys.current = { ...publicKeys.current, ...receivedKeys };
    };

    const handleUserConnected = ({ userId, publicKey }) => {
      console.log(`User connected: ${userId}`);
      if (userId !== currentUserId.current) {
        setOnlineUsers(prevUsers => {
          if (!prevUsers.includes(userId)) return [...prevUsers, userId];
          return prevUsers;
        });
        // Store the new user's public key
        if (publicKey) {
            publicKeys.current[userId] = publicKey;
        }
      }
    };

    const handleUserDisconnected = ({ userId }) => {
      setOnlineUsers(prevUsers => prevUsers.filter(id => id !== userId));
      // Remove the disconnected user's public key
      delete publicKeys.current[userId];
    };

    const handleNewMessage = (message) => {
      // *** DECRYPTION LOGIC ***
      // The message content we receive is encrypted. We must decrypt it.
      try {
        const crypt = new JSEncrypt();
        crypt.setPrivateKey(keys.current.privateKey);
        const decryptedContent = crypt.decrypt(message.content);

        if (decryptedContent) {
            const decryptedMessage = { ...message, content: decryptedContent };
            const chatPartnerId = decryptedMessage.sender;

            setMessages(prevMessages => {
                const newMessages = { ...prevMessages };
                if (!newMessages[chatPartnerId]) {
                    newMessages[chatPartnerId] = [];
                }
                newMessages[chatPartnerId].push(decryptedMessage);
                return newMessages;
            });
        } else {
            console.error("Failed to decrypt message.");
        }
      } catch (error) {
          console.error("An error occurred during decryption:", error);
      }
    };

    // === 4. ATTACH EVENT LISTENERS ===
    newSocket.on('connect', handleConnect);
    newSocket.on('online_users_list', handleOnlineUsers);
    newSocket.on('public_keys_list', handleReceivePublicKeys); // New listener
    newSocket.on('user_connected', handleUserConnected);
    newSocket.on('user_disconnected', handleUserDisconnected);
    newSocket.on('new_message', handleNewMessage);

    // === 5. CLEANUP FUNCTION ===
    return () => {
      console.log("Cleaning up socket listeners...");
      newSocket.off('connect');
      newSocket.off('online_users_list');
      newSocket.off('public_keys_list');
      newSocket.off('user_connected');
      newSocket.off('user_disconnected');
      newSocket.off('new_message');
      newSocket.close();
    };
  }, [token]);

  // Effect to scroll to the bottom of the chat box when new messages arrive
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages, activeChatUserId]);

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!currentMessage.trim() || !activeChatUserId || !socket) return;

    // *** ENCRYPTION LOGIC ***
    const recipientPublicKey = publicKeys.current[activeChatUserId];
    if (!recipientPublicKey) {
        alert("Could not find the recipient's public key. Cannot send message.");
        return;
    }

    try {
        const crypt = new JSEncrypt();
        crypt.setPublicKey(recipientPublicKey);
        const encryptedContent = crypt.encrypt(currentMessage);

        if (encryptedContent) {
            // We only emit the encrypted message. We don't do an optimistic update
            // because we want to ensure the message is only shown after successful decryption on our end.
            socket.emit('private_message', {
              recipientId: activeChatUserId,
              content: encryptedContent, // Send the encrypted content
            });
            setCurrentMessage('');
        } else {
            alert("Encryption failed. Message not sent.");
        }
    } catch (error) {
        console.error("An error occurred during encryption:", error);
        alert("Encryption failed. Message not sent.");
    }
  };

  return (
    <div style={{ display: 'flex', height: '90vh', background: '#111827', color: '#f3f4f6' }}>
      {/* Left Panel: Online Users */}
      <div style={{ width: '30%', borderRight: '1px solid #374151', padding: '10px' }}>
        <h2>Online Users</h2>
        <ul>
          {onlineUsers.map(userId => (
            <li 
              key={userId} 
              onClick={() => setActiveChatUserId(userId)}
              style={{
                cursor: 'pointer',
                fontWeight: userId === activeChatUserId ? 'bold' : 'normal',
                padding: '8px',
                margin: '2px 0',
                borderRadius: '5px',
                backgroundColor: userId === activeChatUserId ? '#3b82f6' : 'transparent'
              }}
            >
              {userId.substring(0, 12)}...
            </li>
          ))}
        </ul>
      </div>

      {/* Right Panel: Chat Window */}
      <div style={{ width: '70%', padding: '10px', display: 'flex', flexDirection: 'column' }}>
        {activeChatUserId ? (
          <>
            <h3>Chat with {activeChatUserId.substring(0, 12)}...</h3>
            <div ref={chatBoxRef} style={{ flexGrow: 1, border: '1px solid #374151', marginBottom: '10px', padding: '10px', overflowY: 'auto' }}>
              {(messages[activeChatUserId] || []).map((msg, index) => (
                <div key={index} className={`message-container ${msg.sender === currentUserId.current ? 'sent' : 'received'}`}>
                  <div className="message-bubble">
                    {msg.content} {/* This is now the DECRYPTED content */}
                  </div>
                </div>
              ))}
            </div>
            <form onSubmit={handleSendMessage} style={{ display: 'flex' }}>
              <input
                type="text"
                value={currentMessage}
                onChange={(e) => setCurrentMessage(e.target.value)}
                placeholder="Type an encrypted message..."
                style={{ flexGrow: 1, padding: '10px', background: '#374151', border: '1px solid #4b5563', borderRadius: '5px', color: 'white' }}
              />
              <button type="submit" style={{ padding: '10px 15px', background: '#2563eb', border: 'none', borderRadius: '5px', color: 'white', marginLeft: '10px' }}>Send Encrypted</button>
            </form>
          </>
        ) : (
          <h3 style={{ textAlign: 'center', alignSelf: 'center' }}>Select a user to start a secure chat</h3>
        )}
      </div>
    </div>
  );
};

export default Chat;
