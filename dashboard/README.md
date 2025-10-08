# OneRing MCP Dashboard

A modern, responsive React-based web dashboard for managing and monitoring the OneRing MCP Hub.

## Features

### Core Functionality
- **Server Management**: Add, edit, delete, and toggle MCP servers (HTTP and stdio types)
- **Real-time Health Monitoring**: Auto-refreshing health status with visual indicators
- **Tool Browser**: Explore and search all available tools from connected servers
- **Request Logging**: Paginated log viewer with real-time streaming and CSV export
- **Analytics Dashboard**: Performance metrics, usage statistics, and error tracking
- **Secrets Management**: Secure storage and rotation of environment variables

### Technical Features
- Built with React 18+ and TypeScript
- Modern UI with Tailwind CSS
- TanStack Query (React Query) for data fetching
- React Router for navigation
- React Hook Form + Zod for form validation
- Recharts for data visualization
- Responsive design (mobile/tablet/desktop)
- Dark mode support
- Toast notifications
- Protected routes with authentication

## Project Structure

```
dashboard/
├── src/
│   ├── components/
│   │   ├── ui/              # Reusable UI components
│   │   │   ├── Badge.tsx
│   │   │   ├── Button.tsx
│   │   │   ├── Card.tsx
│   │   │   ├── Dialog.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── Label.tsx
│   │   │   ├── Select.tsx
│   │   │   ├── Spinner.tsx
│   │   │   ├── Table.tsx
│   │   │   ├── Textarea.tsx
│   │   │   └── Toast.tsx
│   │   ├── Analytics.tsx
│   │   ├── HealthMonitor.tsx
│   │   ├── Layout.tsx
│   │   ├── LogViewer.tsx
│   │   ├── SecretsManager.tsx
│   │   ├── ServerForm.tsx
│   │   ├── ServerList.tsx
│   │   └── ToolBrowser.tsx
│   ├── hooks/
│   │   ├── useAnalytics.ts
│   │   ├── useAuth.ts
│   │   ├── useHealth.ts
│   │   ├── useLogs.ts
│   │   ├── useSecrets.ts
│   │   └── useServers.ts
│   ├── lib/
│   │   ├── api.ts           # API client
│   │   ├── types.ts         # TypeScript interfaces
│   │   └── utils.ts         # Utility functions
│   ├── pages/
│   │   ├── AnalyticsPage.tsx
│   │   ├── DashboardPage.tsx
│   │   ├── HealthPage.tsx
│   │   ├── LoginPage.tsx
│   │   ├── LogsPage.tsx
│   │   ├── SecretsPage.tsx
│   │   ├── ServersPage.tsx
│   │   └── ToolsPage.tsx
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── public/
├── .env                     # Environment configuration
├── .env.example
├── index.html
├── package.json
├── postcss.config.js
├── tailwind.config.js
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
└── vite.config.ts
```

## Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn
- OneRing MCP server running (default: http://localhost:9000)

### Installation

1. Navigate to the dashboard directory:
```bash
cd dashboard
```

2. Install dependencies:
```bash
npm install
```

3. Configure environment (optional):
```bash
cp .env.example .env
# Edit .env if needed (default proxies to localhost:9000)
```

### Development

Run the development server:
```bash
npm run dev
```

The dashboard will be available at `http://localhost:5173`

The Vite dev server is configured to proxy API requests to `http://localhost:9000`, so make sure your OneRing server is running.

### Building for Production

Build the application:
```bash
npm run build
```

Build output will be in the `dist/` directory.

Preview the production build:
```bash
npm run preview
```

## Configuration

### Environment Variables

Create a `.env` file in the dashboard directory:

```env
# API Base URL (leave empty for same-origin or proxy, or set to server URL)
VITE_API_BASE=
```

For development, leave `VITE_API_BASE` empty to use the Vite proxy configuration.

For production builds, set it to your OneRing server URL (e.g., `http://your-server:9000`) or leave empty if serving from the same origin.

### Vite Proxy Configuration

The development server proxies API requests to avoid CORS issues:

```typescript
// vite.config.ts
server: {
  proxy: {
    '/api': {
      target: 'http://localhost:9000',
      changeOrigin: true,
    },
    '/mcp': {
      target: 'http://localhost:9000',
      changeOrigin: true,
    },
  },
}
```

## Authentication

The dashboard uses token-based authentication:

1. On first visit, you'll see the login page
2. Enter your admin token (set in OneRing server's `ADMIN_TOKEN` environment variable)
3. Token is stored in localStorage for subsequent visits
4. Click "Logout" in the sidebar to clear the token

## API Integration

The dashboard integrates with the following OneRing API endpoints:

### Server Management
- `GET /api/servers` - List all servers
- `POST /api/servers` - Create/update server
- `DELETE /api/servers/:name` - Delete server
- `PATCH /api/servers/:name/enable` - Enable server
- `PATCH /api/servers/:name/disable` - Disable server

### Health Monitoring
- `GET /api/health/summary` - Overall health summary
- `GET /api/health/servers` - All server health
- `GET /api/health/servers/:name` - Specific server health

### Tools
- `POST /mcp` - JSON-RPC endpoint for tool listing

### Analytics
- `GET /api/analytics/summary` - Analytics summary
- `GET /api/analytics/servers` - Per-server analytics
- `GET /api/analytics/tools` - Tool usage statistics
- `GET /api/analytics/errors` - Error analytics
- `GET /api/analytics/performance` - Performance metrics

### Logs
- `GET /api/logs` - Paginated logs
- `GET /api/logs/stream` - Server-Sent Events for real-time logs
- `GET /api/logs/export/csv` - Export logs as CSV

### Secrets
- `GET /api/secrets` - List secrets (values hidden)
- `POST /api/secrets` - Create secret
- `PUT /api/secrets/:name` - Update secret
- `DELETE /api/secrets/:name` - Delete secret

## Features in Detail

### Dashboard Overview
- Quick stats overview (servers, health, requests, error rate)
- Active servers list
- System health summary
- Quick action buttons

### Server Management
- Add HTTP or stdio-based MCP servers
- Edit server configuration
- Enable/disable servers
- Delete servers (with confirmation)
- View server details (type, endpoint, creation date)

### Health Monitoring
- Real-time health status
- Auto-refresh every 30 seconds
- Visual status indicators (online/offline/error)
- Server uptime and failure counts
- Last check timestamps

### Tool Browser
- List all available tools
- Search and filter by server or tool name
- View tool descriptions and schemas
- Tool usage statistics

### Log Viewer
- Paginated log table
- Filter by server, method, status, date range
- Real-time log streaming
- Export logs to CSV
- Performance metrics (latency)

### Analytics
- Request volume over time
- Success/error rates
- Average latency
- Per-server statistics
- Top tools by usage
- Error distribution

### Secrets Management
- Create/update/delete secrets
- Secrets values are never displayed after creation
- Track creation and rotation dates
- Secure storage in encrypted SQLite database

## Dark Mode

The dashboard supports light and dark themes:
- Toggle via the sidebar button
- Theme preference is saved to localStorage
- Synced with system preference on first visit

## Responsive Design

The dashboard is fully responsive:
- **Mobile**: Collapsible sidebar, touch-friendly controls
- **Tablet**: Optimized layouts for medium screens
- **Desktop**: Full sidebar, multi-column layouts

## Development

### Code Style
- TypeScript strict mode enabled
- ESLint for code linting
- Consistent component patterns
- Separation of concerns (hooks, components, pages)

### Component Patterns
- Functional components with hooks
- Custom hooks for data fetching
- Reusable UI components
- Type-safe props and state

### State Management
- TanStack Query for server state
- React Context for auth state
- Local component state where appropriate
- No global state library needed

## Performance Optimization

- Code splitting with React Router
- React Query caching and deduplication
- Lazy loading of routes
- Optimized re-renders with memo/useMemo
- Auto-refresh intervals (30s for health, configurable)

## Browser Support

- Chrome/Edge (latest)
- Firefox (latest)
- Safari (latest)
- Mobile browsers (iOS Safari, Chrome)

## Troubleshooting

### Cannot connect to server
- Ensure OneRing server is running on port 9000
- Check VITE_API_BASE environment variable
- Verify proxy configuration in vite.config.ts

### Authentication fails
- Verify admin token matches server's ADMIN_TOKEN
- Check browser console for errors
- Clear localStorage and try again

### Build errors
- Delete node_modules and package-lock.json
- Run `npm install` again
- Ensure Node.js version is 18+

## Contributing

When adding new features:
1. Create components in appropriate directories
2. Add TypeScript types to lib/types.ts
3. Create custom hooks for data fetching
4. Follow existing code patterns
5. Test on mobile and desktop

## License

Same as OneRing MCP Hub project.
