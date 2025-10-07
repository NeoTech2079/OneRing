# ============================================
# OneRing MCP Hub - Makefile
# ============================================
# Convenient commands for Docker operations
# ============================================

.PHONY: help build up down restart logs shell clean prune backup health stats

# Default target
.DEFAULT_GOAL := help

# Variables
COMPOSE := docker-compose
CONTAINER := onering-mcp-hub
IMAGE := onering-mcp:latest

help: ## Show this help message
	@echo "OneRing MCP Hub - Docker Commands"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ============================================
# Build & Deploy
# ============================================

build: ## Build Docker image
	@echo "Building Docker image..."
	$(COMPOSE) build --no-cache

up: ## Start containers in background
	@echo "Starting containers..."
	$(COMPOSE) up -d

down: ## Stop and remove containers
	@echo "Stopping containers..."
	$(COMPOSE) down

restart: ## Restart containers
	@echo "Restarting containers..."
	$(COMPOSE) restart

start: ## Start existing containers
	@echo "Starting existing containers..."
	$(COMPOSE) start

stop: ## Stop containers without removing
	@echo "Stopping containers..."
	$(COMPOSE) stop

# ============================================
# Development
# ============================================

dev: ## Build and start in development mode
	@echo "Starting in development mode..."
	$(COMPOSE) up --build

rebuild: ## Rebuild and restart containers
	@echo "Rebuilding containers..."
	$(COMPOSE) down
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d

# ============================================
# Monitoring
# ============================================

logs: ## View container logs (follow)
	$(COMPOSE) logs -f

logs-tail: ## View last 100 lines of logs
	$(COMPOSE) logs --tail=100

ps: ## List running containers
	$(COMPOSE) ps

stats: ## Show container resource usage
	docker stats $(CONTAINER)

health: ## Check container health status
	@docker inspect --format='{{.State.Health.Status}}' $(CONTAINER) 2>/dev/null || echo "Container not running"

inspect: ## Inspect container details
	docker inspect $(CONTAINER)

# ============================================
# Maintenance
# ============================================

shell: ## Open shell in running container
	docker exec -it $(CONTAINER) /bin/sh

shell-root: ## Open root shell in running container
	docker exec -it -u root $(CONTAINER) /bin/sh

backup: ## Backup SQLite database
	@mkdir -p ./data/backups
	@cp ./data/onering.sqlite ./data/backups/onering-$$(date +%Y%m%d-%H%M%S).sqlite
	@echo "Database backed up to ./data/backups/"

clean: ## Remove stopped containers and unused images
	@echo "Cleaning up..."
	$(COMPOSE) down -v
	docker system prune -f

prune: ## Deep clean - remove all unused Docker resources
	@echo "WARNING: This will remove all unused Docker resources!"
	@read -p "Are you sure? [y/N] " -n 1 -r; \
	echo; \
	if [[ $$REPLY =~ ^[Yy]$$ ]]; then \
		docker system prune -a --volumes -f; \
	fi

# ============================================
# Environment Setup
# ============================================

env: ## Create .env file from template
	@if [ ! -f .env ]; then \
		cp .env.example .env; \
		echo ".env file created. Please edit it with your configuration."; \
	else \
		echo ".env file already exists."; \
	fi

env-docker: ## Create .env file from Docker template
	@if [ ! -f .env ]; then \
		cp .env.docker .env; \
		echo ".env file created from Docker template. Please edit it with your configuration."; \
	else \
		echo ".env file already exists."; \
	fi

# ============================================
# Testing
# ============================================

test-health: ## Test health endpoint
	@curl -f http://localhost:9000/health || echo "Health check failed"

test-api: ## Test API availability
	@echo "Testing OneRing API..."
	@curl -s http://localhost:9000/health | jq . || echo "API not responding"

# ============================================
# Database
# ============================================

db-shell: ## Open SQLite shell for database
	docker exec -it $(CONTAINER) sqlite3 /app/data/onering.sqlite

db-size: ## Show database file size
	@du -h ./data/onering.sqlite

db-backup-restore: ## Restore database from latest backup
	@LATEST=$$(ls -t ./data/backups/*.sqlite | head -1); \
	if [ -z "$$LATEST" ]; then \
		echo "No backups found"; \
	else \
		echo "Restoring from $$LATEST"; \
		$(COMPOSE) stop; \
		cp $$LATEST ./data/onering.sqlite; \
		$(COMPOSE) start; \
	fi

# ============================================
# Production
# ============================================

deploy: env build up logs-tail ## Full deployment (env, build, start, logs)

update: ## Update application (pull, rebuild, restart)
	@echo "Updating application..."
	git pull
	$(COMPOSE) down
	$(COMPOSE) build --no-cache
	$(COMPOSE) up -d
	@echo "Update complete!"

# ============================================
# Troubleshooting
# ============================================

debug: ## Show detailed debug information
	@echo "=== Container Status ==="
	$(COMPOSE) ps
	@echo ""
	@echo "=== Health Status ==="
	@docker inspect --format='{{json .State.Health}}' $(CONTAINER) | jq . || echo "No health info"
	@echo ""
	@echo "=== Resource Usage ==="
	@docker stats $(CONTAINER) --no-stream
	@echo ""
	@echo "=== Recent Logs ==="
	$(COMPOSE) logs --tail=20

check-ports: ## Check if port 9000 is available
	@echo "Checking port 9000..."
	@netstat -tuln | grep 9000 || echo "Port 9000 is available"

check-env: ## Validate .env file exists
	@if [ -f .env ]; then \
		echo ".env file exists"; \
		grep -v '^#' .env | grep -v '^$$'; \
	else \
		echo "ERROR: .env file not found!"; \
		exit 1; \
	fi
