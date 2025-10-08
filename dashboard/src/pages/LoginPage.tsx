import { useState, type FormEvent } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Label } from '@/components/ui/Label';
import { useToast } from '@/components/ui/Toast';
import { Key } from 'lucide-react';

export function LoginPage() {
  const [token, setToken] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { setToken: setAuthToken } = useAuth();
  const { addToast } = useToast();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!token.trim()) {
      addToast('error', 'Please enter an admin token');
      return;
    }

    setIsLoading(true);

    try {
      // Test the token by making a request to the API
      const response = await fetch('/api/servers', {
        headers: {
          'X-Admin-Token': token,
        },
      });

      if (response.ok) {
        setAuthToken(token);
        addToast('success', 'Successfully authenticated!');
      } else {
        addToast('error', 'Invalid admin token');
      }
    } catch (error) {
      addToast('error', 'Failed to connect to server');
      console.error('Login error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-3xl">O</span>
            </div>
          </div>
          <CardTitle className="text-2xl">OneRing MCP Hub</CardTitle>
          <CardDescription>
            Enter your admin token to access the dashboard
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="token">Admin Token</Label>
              <div className="relative">
                <Key className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="token"
                  type="password"
                  placeholder="Enter your admin token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  className="pl-10"
                  disabled={isLoading}
                  autoFocus
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? 'Authenticating...' : 'Sign In'}
            </Button>
          </form>
          <div className="mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              The admin token is set in your OneRing server's environment variables
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
