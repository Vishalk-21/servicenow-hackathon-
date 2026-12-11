import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { Layout } from './components';
import Confirmation from './pages/Confirmation';
import Home from './pages/Home';
import { Login, Privacy, Resources } from './pages/Info';
import Recommendations from './pages/Recommendations';
import RequestDetail from './pages/RequestDetail';
import Requests from './pages/Requests';
import Review from './pages/Review';
import Services from './pages/Services';
import Staff from './pages/Staff';
import Support from './pages/Support';
import { useApp } from './store';
import './styles.css';

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <main className="page">
          <div className="container">
            <div className="card empty">
              <h2>Something went wrong</h2>
              <p>You can return home or browse university services directly.</p>
              <Link className="btn primary" to="/services" onClick={() => this.setState({ hasError: false })}>
                Browse services
              </Link>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

function App() {
  React.useEffect(() => {
    void useApp.getState().loadRequests();
  }, []);

  return (
    <BrowserRouter>
      <Toaster position="top-right" richColors />
      <ErrorBoundary>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="*"
            element={
              <Layout>
                <Routes>
                  <Route path="/support" element={<Support />} />
                  <Route path="/recommendations" element={<Recommendations />} />
                  <Route path="/review" element={<Review />} />
                  <Route path="/confirmation/:requestId" element={<Confirmation />} />
                  <Route path="/requests" element={<Requests />} />
                  <Route path="/requests/:requestId" element={<RequestDetail />} />
                  <Route path="/services" element={<Services />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/resources" element={<Resources />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Login initialMode="register" />} />
                  <Route path="/staff/demo" element={<Staff />} />
                  <Route path="*" element={<Home />} />
                </Routes>
              </Layout>
            }
          />
        </Routes>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
