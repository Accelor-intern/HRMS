# Use a lightweight Node.js base image (Alpine for smaller size)
FROM node:18-alpine AS base

# Set working directory inside the container
WORKDIR /app

# Copy package files first for better caching (install deps before code changes)
COPY package*.json ./

# Install dependencies (production only to keep image lean)
RUN npm ci --only=production && npm cache clean --force

# Copy the rest of your application code
COPY . .

# Expose the port your app runs on (change 3000 if needed)
EXPOSE 3000

# Health check (optional: pings your server endpoint if you have one)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })" || exit 1

# Start the application
CMD ["node", "server.js"]