# OneRing MCP Hub - Docker Deployment

## Overview

Complete Docker deployment configuration for the OneRing MCP Hub project with production-ready best practices.

## Files Created

### Core Docker Files
1. **Dockerfile** - Multi-stage production-optimized image
   - Location: `/home/hideki/tools/docker/OneRing/Dockerfile`
   - Features: Node.js 22 Alpine, multi-stage build, non-root user, health checks

2. **docker-compose.yml** - Orchestration configuration
   - Location: `/home/hideki/tools/docker/OneRing/docker-compose.yml`
   - Features: Port mapping, volume persistence, health checks, resource limits

3. **.dockerignore** - Build context optimization
   - Location: `/home/hideki/tools/docker/OneRing/.dockerignore`
   - Features: Excludes 100+ unnecessary files/directories

### Helper Files
4. **DOCKER_DEPLOYMENT.md** - Comprehensive deployment guide
5. **.env.docker** - Docker-optimized environment template
6. **Makefile** - 30+ convenient Docker commands

## Quick Start (3 Steps)

### 1. Create Environment File
```bash
# Create .env from template
cp .env.docker .env

# Generate secure admin token
openssl rand -hex 32

# Edit .env and paste the token
nano .env
```

### 2. Build and Start
```bash
# Using Docker Compose
docker compose up -d --build

# Or using Makefile
make build
make up
```

### 3. Verify
```bash
# Check health
curl http://localhost:9000/health

# View logs
docker compose logs -f

# Or using Makefile
make logs
```

## Architecture

### Multi-Stage Build
```
Build Stage (builder)          Production Stage
┌─────────────────────┐       ┌──────────────────────┐
│ node:22-alpine      │       │ node:22-alpine       │
│ + Build tools       │       │ + Runtime only       │
│ + TypeScript        │──────>│ + Compiled JS        │
│ + All dependencies  │       │ + Prod dependencies  │
└─────────────────────┘       │ + Non-root user      │
                              │ + Health checks      │
                              └──────────────────────┘
```

### Container Structure
```
/app/
├── dist/              (Compiled TypeScript)
├── node_modules/      (Production dependencies only)
├── data/              (SQLite database - mounted volume)
│   └── onering.sqlite
└── package.json
```

## Security Features

### Implemented Security Measures
- ✅ Non-root user (UID 1001, GID 1001)
- ✅ Minimal Alpine Linux base image
- ✅ Multi-stage build (reduced attack surface)
- ✅ Health checks for monitoring
- ✅ Resource limits (CPU, memory)
- ✅ Security options (no-new-privileges)
- ✅ Network isolation
- ✅ Environment file for secrets
- ✅ Proper file permissions
- ✅ dumb-init for signal handling

### Security Checklist
```bash
# 1. Generate strong admin token (32+ chars)
openssl rand -hex 32

# 2. Set ALLOWED_ORIGINS in production
echo "ALLOWED_ORIGINS=https://yourdomain.com" >> .env

# 3. Use HTTPS reverse proxy (nginx/Traefik)

# 4. Enable firewall
sudo ufw allow 9000/tcp

# 5. Regular updates
docker compose pull
docker compose up -d

# 6. Monitor logs
make logs

# 7. Backup database
make backup
```

## Available Commands (Makefile)

### Essential Commands
```bash
make help           # Show all commands
make build          # Build Docker image
make up             # Start containers
make down           # Stop and remove containers
make logs           # View logs (follow mode)
make restart        # Restart containers
make health         # Check health status
```

### Development Commands
```bash
make dev            # Start in development mode
make rebuild        # Rebuild from scratch
make shell          # Open shell in container
make shell-root     # Open root shell
```

### Maintenance Commands
```bash
make backup         # Backup SQLite database
make clean          # Remove containers and images
make update         # Pull, rebuild, restart
make stats          # Show resource usage
```

### Database Commands
```bash
make db-shell       # Open SQLite shell
make db-size        # Show database size
make db-backup-restore  # Restore from latest backup
```

### Troubleshooting Commands
```bash
make debug          # Show detailed debug info
make check-ports    # Check if port 9000 is available
make check-env      # Validate .env file
make test-health    # Test health endpoint
```

## Production Deployment

### Recommended Setup
```yaml
1. Docker Host (VM/VPS)
   └── OneRing Container (port 9000)
       ├── Volume: ./data (SQLite persistence)
       └── Network: bridge

2. Reverse Proxy (nginx/Traefik)
   ├── SSL/TLS termination
   ├── Domain: onering.yourdomain.com
   └── Proxy to: localhost:9000

3. Monitoring (optional)
   ├── Health checks
   ├── Log aggregation
   └── Alerts
```

### nginx Reverse Proxy Example
```nginx
server {
    listen 443 ssl http2;
    server_name onering.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/onering.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/onering.yourdomain.com/privkey.pem;

    location / {
        proxy_pass http://localhost:9000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## Resource Requirements

### Minimum Specifications
- CPU: 0.5 cores
- RAM: 256 MB
- Disk: 1 GB (application + database)
- Network: Port 9000 accessible

### Recommended Specifications
- CPU: 1-2 cores
- RAM: 512 MB - 1 GB
- Disk: 5 GB (with logs and backups)
- Network: Port 9000 behind reverse proxy

### Adjust Resource Limits
Edit `docker-compose.yml`:
```yaml
deploy:
  resources:
    limits:
      cpus: '2.0'      # Maximum CPU
      memory: 1G       # Maximum RAM
    reservations:
      cpus: '0.5'      # Minimum CPU
      memory: 256M     # Minimum RAM
```

## Monitoring

### Health Checks
The container includes automatic health checks:
```bash
# Manual health check
curl http://localhost:9000/health

# Docker health status
docker inspect --format='{{.State.Health.Status}}' onering-mcp-hub

# Using Makefile
make health
```

### Logging
```bash
# Follow logs
docker compose logs -f

# Last 100 lines
docker compose logs --tail=100

# Specific service
docker compose logs onering

# Using Makefile
make logs
make logs-tail
```

### Resource Usage
```bash
# Real-time stats
docker stats onering-mcp-hub

# Using Makefile
make stats
```

## Backup and Recovery

### Automatic Backups
```bash
# Create backup
make backup

# Backups stored in: ./data/backups/
# Format: onering-YYYYMMDD-HHMMSS.sqlite
```

### Manual Backup
```bash
# Stop container
docker compose stop

# Copy database
cp ./data/onering.sqlite ./data/onering-backup.sqlite

# Restart container
docker compose start
```

### Restore from Backup
```bash
# Stop container
docker compose stop

# Restore database
cp ./data/backups/onering-20251005-120000.sqlite ./data/onering.sqlite

# Restart container
docker compose start

# Or use Makefile
make db-backup-restore
```

## Troubleshooting

### Container won't start
```bash
# Check logs
make logs

# Verify .env exists
make check-env

# Check port availability
make check-ports

# Full debug info
make debug
```

### Health check failing
```bash
# Test health endpoint
make test-health

# Check application logs
make logs-tail

# Inspect container
make inspect
```

### Permission issues
```bash
# Fix data directory permissions
sudo chown -R 1001:1001 ./data

# Or check current permissions
ls -la ./data
```

### Database locked
```bash
# Stop all containers accessing database
docker compose stop

# Check for lock files
ls -la ./data/*.sqlite*

# Remove lock files (if safe)
rm ./data/*.sqlite-shm ./data/*.sqlite-wal

# Restart
docker compose start
```

## Environment Variables

### Required Variables
```bash
ADMIN_TOKEN=<32+ character secure random string>
```

### Optional Variables
```bash
PORT=9000                                    # Server port
NODE_ENV=production                         # Environment
DB_PATH=/app/data/onering.sqlite           # Database path
ALLOWED_ORIGINS=https://yourdomain.com      # CORS origins
```

### Generate Secure Token
```bash
# Using OpenSSL
openssl rand -hex 32

# Using Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Using /dev/urandom
head -c 32 /dev/urandom | base64
```

## Performance Optimization

### Build Optimization
```bash
# Use BuildKit for faster builds
DOCKER_BUILDKIT=1 docker build -t onering-mcp .

# Multi-platform builds
docker buildx build --platform linux/amd64,linux/arm64 -t onering-mcp .
```

### Runtime Optimization
```bash
# Adjust resource limits in docker-compose.yml
# Enable swap limit (if needed)
# Use volume mounts for better I/O performance
```

## Maintenance Schedule

### Daily
- Monitor logs for errors
- Check health status

### Weekly
- Review resource usage
- Check disk space
- Verify backups

### Monthly
- Update base images
- Security updates
- Database optimization
- Review and rotate logs

## Support and Documentation

- **Docker Deployment Guide**: DOCKER_DEPLOYMENT.md
- **Environment Setup**: .env.docker
- **Quick Commands**: `make help`
- **Debug Info**: `make debug`

## Next Steps

1. ✅ Create .env file (`cp .env.docker .env`)
2. ✅ Set ADMIN_TOKEN (generate with `openssl rand -hex 32`)
3. ✅ Build image (`make build`)
4. ✅ Start container (`make up`)
5. ✅ Verify health (`make health`)
6. ✅ Configure reverse proxy (optional)
7. ✅ Set up monitoring (optional)
8. ✅ Schedule backups (`make backup`)

## Additional Resources

- Dockerfile best practices: https://docs.docker.com/develop/develop-images/dockerfile_best-practices/
- Docker Compose reference: https://docs.docker.com/compose/compose-file/
- Security guidelines: https://docs.docker.com/engine/security/

---

**Created**: 2025-10-05
**Version**: 1.0.0
**Docker Version**: 20.10+
**Docker Compose Version**: 2.0+
