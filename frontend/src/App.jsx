import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Landing from './pages/Landing';
import JamRoom from './pages/JamRoom';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/room/:roomId" element={<JamRoom />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
