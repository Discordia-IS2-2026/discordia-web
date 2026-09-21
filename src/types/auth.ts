export interface DemoUser {
  id: string;
}

export interface AuthContextValue {
  user: DemoUser | null;
  isAuthenticated: boolean;
  login: (userId: string) => void;
  logout: () => void;
}
