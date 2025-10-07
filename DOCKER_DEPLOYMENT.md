# OneRing MCP Hub - Docker Deployment Guide

## Quick Start

### Prerequisites
- Docker 20.10+ installed
- Docker Compose 2.0+ installed
- Port 9000 available on host machine

### 1. Environment Setup

Create your `.env` file from the example:
```bash
cp .env.example .env
```

Edit `.env` and set your configuration:
```bash
# Generate a secure admin token
openssl rand -hex 32

# Update .env with the generated token
nano .env
```

### 2. Build and Run

Using Docker Compose (recommended):
```bash
# Build and start the container
docker-compose up -d

# View logs
docker-compose logs -f

# Check status
docker-compose ps
```

### 3. Verify Deployment

Check if the application is healthy:
```bash
# Check health endpoint
curl http://localhost:9000/health

# View container logs
docker-compose logs onering

# Check container status
docker ps | grep onering
```

## Manual Docker Commands

### Build Image
```bash
docker build -t onering-mcp:latest .
```

### Run Container
```bash
docker run -d \
  --name onering-mcp-hub \
  -p 9000:9000 \
  -v $(pwd)/data:/app/data \
  --env-file .env \
  --restart unless-stopped \
  onering-mcp:latest
```

### View Logs
```bash
docker logs -f onering-mcp-hub
```

### Stop Container
```bash
docker stop onering-mcp-hub
```

### Remove Container
```bash
docker rm onering-mcp-hub
```

## Production Deployment

### Security Checklist
- [ ] Set a strong `ADMIN_TOKEN` (32+ characters)
- [ ] Configure `ALLOWED_ORIGINS` for your domain
- [ ] Use HTTPS reverse proxy (nginx, Traefik, etc.)
- [ ] Enable firewall rules (restrict port 9000)
- [ ] Regular security updates (`docker-compose pull && docker-compose up -d`)
- [ ] Backup SQLite database regularly
- [ ] Monitor container health and logs

### Reverse Proxy Setup (nginx example)
```nginx
server {
    listen 443 ssl http2;
    server_name onering.yourdomain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:9000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Resource Limits
Adjust in `docker-compose.yml`:
```yaml
deploy:
  resources:
    limits:
      cpus: '2.0'        # Maximum CPU cores
      memory: 1G         # Maximum RAM
    reservations:
      cpus: '0.5'        # Minimum CPU
      memory: 256M       # Minimum RAM
```

## Maintenance

### Update Application
```bash
# Pull latest code
git pull

# Rebuild and restart
docker-compose down
docker-compose up -d --build
```

### Backup Database
```bash
# Stop the application
docker-compose stop

# Backup SQLite database
cp ./data/onering.sqlite ./data/backups/onering-$(date +%Y%m%d-%H%M%S).sqlite

# Restart
docker-compose start
```

### View Container Stats
```bash
# Real-time stats
docker stats onering-mcp-hub

# Container information
docker inspect onering-mcp-hub
```

### Clean Up Old Images
```bash
# Remove unused images
docker image prune -a

# Remove unused volumes
docker volume prune
```

## Troubleshooting

### Container won't start
```bash
# Check logs
docker-compose logs onering

# Verify .env file exists
ls -la .env

# Check port availability
netstat -tuln | grep 9000
```

### Database issues
```bash
# Check data directory permissions
ls -la ./data

# Verify SQLite file exists
ls -la ./data/onering.sqlite

# Check container can write to volume
docker-compose exec onering ls -la /app/data
```

### Health check failing
```bash
# Check if application is listening
docker-compose exec onering netstat -tuln

# Test health endpoint from inside container
docker-compose exec onering wget -O- http://localhost:9000/health

# Check environment variables
docker-compose exec onering env
```

### Performance issues
```bash
# Check resource usage
docker stats onering-mcp-hub

# Increase resource limits in docker-compose.yml
# Restart with new limits
docker-compose up -d
```

## Multi-Environment Setup

### Development
```bash
docker-compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

### Staging
```bash
docker-compose -f docker-compose.yml -f docker-compose.staging.yml up -d
```

### Production
```bash
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

## Monitoring

### Container Health
```bash
# Check health status
docker inspect --format='{{json .State.Health}}' onering-mcp-hub | jq

# Monitor logs
docker-compose logs -f --tail=100
```

### Database Size
```bash
# Check database size
du -h ./data/onering.sqlite

# View data directory contents
ls -lh ./data/
```

## Support

For issues and questions:
- Check logs: `docker-compose logs`
- Verify configuration: `docker-compose config`
- Review documentation: README.md
