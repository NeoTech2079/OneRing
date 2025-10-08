# OneRing Dashboard - Quick Start Guide

## Prerequisites

- Node.js 18 or higher
- npm or yarn
- OneRing MCP Hub server running (default: http://localhost:9000)

## Installation

```bash
# Navigate to dashboard directory
cd dashboard

# Install dependencies
npm install

# Create environment file (optional)
cp .env.example .env
```

## Development

Start the development server:

```bash
npm run dev
```

The dashboard will be available at:
http://localhost:5173

The development server automatically proxies API requests to http://localhost:9000

## First Time Setup

1. Start your OneRing MCP server:
   ```bash
   cd ..
   npm run dev
   # Or if using Docker:
   docker-compose up
   ```

2. Start the dashboard dev server:
   ```bash
   cd dashboard
   npm run dev
   ```

3. Open http://localhost:5173 in your browser

4. Login with your admin token (set in OneRing's `ADMIN_TOKEN` environment variable)

## Production Build

Build the dashboard for production:

```bash
npm run build
```

The build output will be in the `dist/` directory.

Preview the production build:

```bash
npm run preview
```

## Deployment Options

### Option 1: Serve with OneRing Server

1. Build the dashboard:
   ```bash
   npm run build
   ```

2. Copy the build output to OneRing's static directory:
   ```bash
   cp -r dist/* ../public/
   ```

3. Configure OneRing to serve static files from `/public`

4. Access at: http://localhost:9000/

### Option 2: Separate Static Hosting

1. Build the dashboard with API base URL:
   ```bash
   # Edit .env
   VITE_API_BASE=http://your-onering-server:9000

   # Build
   npm run build
   ```

2. Deploy `dist/` directory to any static hosting:
   - Netlify
   - Vercel
   - AWS S3 + CloudFront
   - GitHub Pages
   - etc.

### Option 3: Docker

Create a Dockerfile in the dashboard directory:

```dockerfile
FROM node:18-alpine as builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

Build and run:

```bash
docker build -t onering-dashboard .
docker run -p 8080:80 onering-dashboard
```

## Configuration

### Environment Variables

Edit `.env` file:

```env
# API Base URL
# Leave empty for same-origin or development proxy
# Set to your OneRing server URL for production
VITE_API_BASE=

# Examples:
# VITE_API_BASE=http://localhost:9000
# VITE_API_BASE=https://onering.example.com
```

### Vite Proxy (Development Only)

The dev server proxies these endpoints to avoid CORS issues:

- `/api/*` → `http://localhost:9000/api/*`
- `/mcp` → `http://localhost:9000/mcp`

Configure in `vite.config.ts` if your OneRing server runs on a different port.

## Features Overview

### Dashboard
- Quick overview of system status
- Server count and health metrics
- Recent activity and statistics

### Servers
- Add/edit/delete MCP servers
- Toggle server enable/disable
- Configure HTTP and stdio server types

### Health Monitoring
- Real-time health status
- Auto-refresh every 30 seconds
- Server uptime and failure tracking

### Tools
- Browse all available tools
- Search and filter
- View tool schemas and descriptions

### Logs
- View paginated request logs
- Filter by server, method, status, date
- Real-time log streaming
- Export logs to CSV

### Analytics
- Request volume and performance
- Error rates and distribution
- Per-server statistics
- Tool usage tracking

### Secrets
- Manage environment variables
- Secure storage
- Rotation tracking

## Troubleshooting

### Cannot connect to API

**Problem**: Dashboard shows connection errors

**Solutions**:
1. Ensure OneRing server is running on port 9000
2. Check console for CORS errors
3. Verify `VITE_API_BASE` in `.env` if set
4. In development, check `vite.config.ts` proxy settings

### Build Errors

**Problem**: `npm run build` fails

**Solutions**:
1. Delete `node_modules` and `package-lock.json`
2. Run `npm install` again
3. Ensure Node.js version is 18 or higher
4. Check for TypeScript errors: `npx tsc --noEmit`

### Authentication Issues

**Problem**: Login fails with valid token

**Solutions**:
1. Verify token matches OneRing's `ADMIN_TOKEN`
2. Check browser console for API errors
3. Clear browser localStorage: `localStorage.clear()`
4. Verify OneRing server is accessible

### Development Server Won't Start

**Problem**: `npm run dev` fails

**Solutions**:
1. Check if port 5173 is already in use
2. Kill any existing Vite processes
3. Check for syntax errors in config files
4. Try deleting `node_modules/.vite` cache

## Development Tips

### Hot Module Replacement (HMR)

The dev server supports HMR. Changes to components will update instantly without page reload.

### React Query DevTools

Press the React Query icon in the bottom-left corner to open DevTools for inspecting queries and cache.

### Linting

Run ESLint to check code quality:

```bash
npm run lint
```

### TypeScript Checking

Check for TypeScript errors without building:

```bash
npx tsc --noEmit
```

## Browser DevTools

### Recommended Extensions

- React Developer Tools
- Redux DevTools (for React Query DevTools)

### Debugging Tips

1. Open browser console to see API requests
2. Check Network tab for failed requests
3. Use React DevTools to inspect component state
4. React Query DevTools shows cache status

## Next Steps

1. **Customize Branding**: Edit logo and colors in UI components
2. **Add Features**: Extend with new pages or components
3. **Integrate Auth**: Add OAuth or SSO if needed
4. **Setup Monitoring**: Add error tracking (Sentry, etc.)
5. **Enable Analytics**: Add user analytics (Google Analytics, etc.)

## Support

For issues or questions:
- Check the main README.md
- Review OneRing documentation
- Open an issue on GitHub

## License

Same as OneRing MCP Hub project.
