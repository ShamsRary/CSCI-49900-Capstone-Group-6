import { BrowserRouter, Routes, Route, Link, NavLink, Navigate } from 'react-router-dom'
import { useState } from 'react'
import Home from './pages/Home'
import Library from './pages/Library'
import Login from './pages/Login'
import Puzzle from './pages/Puzzle'
import Create from './pages/Create'
import Groups from './pages/Groups'
import logo from './assets/cube.png'

function readStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function App() {
  const [currentUser, setCurrentUser] = useState(readStoredUser);

  function handleLogout() {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('user');
    setCurrentUser(null);
  }

  return (
    <BrowserRouter>
      <header className="site-header">
        <nav className="site-nav" aria-label="Main navigation">
          <Link className="brand" to="/" aria-label="Crossy Word home">
            <img src={logo} alt="" />
            <span>Crossy <span className="brand-accent">Word</span></span>
          </Link>

          <div className="nav-links">
            {!currentUser && <NavLink to="/" end>Home</NavLink>}
            <NavLink to="/puzzle" state={{ title: 'Demo Puzzle' }}>Demo</NavLink>
            <NavLink to="/create">Create</NavLink>
            <NavLink to="/library">Collection</NavLink>
            <NavLink to="/groups">Groups</NavLink>
          </div>

          {currentUser ? (
            <button
              className="nav-account nav-account-logout"
              type="button"
              onClick={handleLogout}
            >
              Log Out ({currentUser.username})
            </button>
          ) : (
            <Link className="nav-account" to="/login">Sign Up</Link>
          )}
        </nav>
      </header>

      <Routes>
        <Route path="/" element={currentUser ? <Navigate to="/library" replace /> : <Home />} />
        <Route path="/library" element={<Library />} />
        <Route path="/groups" element={<Groups />} />
        <Route
          path="/login"
          element={<Login onLogin={(user) => setCurrentUser(user)} />}
        />
        <Route path="/puzzle" element={<Puzzle />} />
        <Route path="/create" element={<Create />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
