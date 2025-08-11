// src/App.jsx

import React, { useState } from 'react';
import Auth from './Auth'; // We will create this next
import Chat from './Chat'; // We will create this too

function App() {
  // We'll store the token we get from the backend here
  const [token, setToken] = useState(sessionStorage.getItem('token'));

  const handleLoginSuccess = (receivedToken) => {
    sessionStorage.setItem('token', receivedToken); // Store token in session storage
    setToken(receivedToken);
  };

  return (
    <div className="App">
      <h1>Orion Chat</h1>
      {token ? (
        <Chat token={token} /> // If we have a token, show the Chat component
      ) : (
        <Auth onLoginSuccess={handleLoginSuccess} /> // Otherwise, show the Auth component
      )}
    </div>
  );
}

export default App;