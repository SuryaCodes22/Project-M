import { createContext, useState, useContext, useEffect } from 'react';
import api, { tokenStore } from '../lib/axios';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  // Only wait for the profile if there is a saved token
  const [loading, setLoading] = useState(() => Boolean(tokenStore.getAccess()));

  useEffect(() => {
    const token = tokenStore.getAccess();
    if (token) {
      api.get('/users/me/')
        .then(res => {
          setUser({ token, ...res.data });
        })
        .catch(err => {
          console.error("Failed to fetch user profile", err);
          setUser({ token });
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, []);

  // Store tokens (from login, sign-up or password reset) and load the profile
  const startSession = async ({ access, refresh }) => {
    tokenStore.set(access, refresh);
    const profileRes = await api.get('/users/me/');
    setUser({ token: access, ...profileRes.data });
  };

  const login = async (email, password) => {
    try {
      const response = await api.post('/auth/token/', { email, password });
      await startSession(response.data);
      return true;
    } catch (error) {
      console.error('Login failed', error);
      return false;
    }
  };

  // Save profile changes (e.g. { display_name, bio }) and update the app right away
  const updateProfile = async (fields) => {
    const res = await api.patch('/users/me/', fields);
    setUser(prev => ({ ...prev, ...res.data }));
    return res.data;
  };

  const logout = () => {
    tokenStore.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, startSession, updateProfile, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
