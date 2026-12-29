import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Home from './pages/Home.jsx';
import Tracking from './pages/Tracking.jsx';
import TrailDetail from './pages/TrailDetail.jsx';
import Spinner from './components/Spinner.jsx';

function Protected({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="center-screen"><Spinner /></div>;
  return user ? children : <Navigate to="/login" replace />;
}

function PublicOnly({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="center-screen"><Spinner /></div>;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><AuthPage mode="login" /></PublicOnly>} />
      <Route path="/signup" element={<PublicOnly><AuthPage mode="signup" /></PublicOnly>} />
      <Route path="/" element={<Protected><Home /></Protected>} />
      <Route path="/track" element={<Protected><Tracking /></Protected>} />
      <Route path="/trails/local/:clientId" element={<Protected><TrailDetail /></Protected>} />
      <Route path="/trails/:id" element={<Protected><TrailDetail /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
