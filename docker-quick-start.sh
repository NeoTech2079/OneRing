#!/bin/bash
# ============================================
# OneRing MCP Hub - Quick Start Script
# ============================================
# Automated setup and deployment
# ============================================

set -e

echo "================================================"
echo "OneRing MCP Hub - Quick Start Deployment"
echo "================================================"
echo ""

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "ERROR: Docker is not installed!"
    echo "Please install Docker: https://docs.docker.com/get-docker/"
    exit 1
fi

# Check if Docker Compose is available
if ! docker compose version &> /dev/null; then
    echo "ERROR: Docker Compose is not available!"
    echo "Please install Docker Compose: https://docs.docker.com/compose/install/"
    exit 1
fi

echo "✓ Docker is installed"
echo "✓ Docker Compose is available"
echo ""

# Check if .env exists
if [ ! -f .env ]; then
    echo "Creating .env file from template..."
    
    if [ -f .env.docker ]; then
        cp .env.docker .env
    elif [ -f .env.example ]; then
        cp .env.example .env
    else
        echo "ERROR: No .env template found!"
        exit 1
    fi
    
    echo "✓ .env file created"
    echo ""
    echo "IMPORTANT: Please edit .env and set your ADMIN_TOKEN"
    echo ""
    echo "Generate a secure token:"
    echo "  openssl rand -hex 32"
    echo ""
    
    # Generate a token suggestion
    if command -v openssl &> /dev/null; then
        TOKEN=$(openssl rand -hex 32)
        echo "Suggested token (copy this): $TOKEN"
        echo ""
        
        # Ask if user wants to use this token
        read -p "Use this generated token? [y/N] " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            # Update .env with the generated token
            sed -i "s/CHANGE_THIS_TO_A_SECURE_RANDOM_TOKEN_AT_LEAST_32_CHARACTERS/$TOKEN/" .env
            echo "✓ ADMIN_TOKEN set in .env"
        else
            echo "Please manually edit .env and set your ADMIN_TOKEN"
            exit 0
        fi
    else
        echo "Please manually edit .env and set your ADMIN_TOKEN"
        exit 0
    fi
else
    echo "✓ .env file exists"
fi

echo ""
echo "================================================"
echo "Building Docker image..."
echo "================================================"
echo ""

docker compose build

echo ""
echo "✓ Image built successfully"
echo ""
echo "================================================"
echo "Starting containers..."
echo "================================================"
echo ""

docker compose up -d

echo ""
echo "✓ Containers started"
echo ""

# Wait for health check
echo "Waiting for health check..."
sleep 5

# Check health
if curl -f -s http://localhost:9000/health > /dev/null 2>&1; then
    echo "✓ Application is healthy!"
else
    echo "⚠ Health check pending... (this is normal on first start)"
    echo "  Check logs with: docker compose logs -f"
fi

echo ""
echo "================================================"
echo "Deployment Complete!"
echo "================================================"
echo ""
echo "OneRing MCP Hub is now running at:"
echo "  http://localhost:9000"
echo ""
echo "Useful commands:"
echo "  docker compose logs -f        # View logs"
echo "  docker compose ps             # Check status"
echo "  docker compose stop           # Stop containers"
echo "  docker compose restart        # Restart containers"
echo "  make help                     # See all available commands"
echo ""
echo "Next steps:"
echo "  1. Test health endpoint: curl http://localhost:9000/health"
echo "  2. Configure reverse proxy for production"
echo "  3. Set up backups: make backup"
echo "  4. Review DOCKER_DEPLOYMENT.md for more information"
echo ""
