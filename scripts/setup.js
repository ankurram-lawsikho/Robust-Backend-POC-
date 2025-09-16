#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('🚀 Setting up Robust Backend Security POC...\n');

// Check if .env exists
const envPath = path.join(__dirname, '..', '.env');
if (!fs.existsSync(envPath)) {
  console.log('📝 Creating .env file from template...');
  const envExample = fs.readFileSync(path.join(__dirname, '..', 'env.example'), 'utf8');
  fs.writeFileSync(envPath, envExample);
  console.log('✅ .env file created. Please update with your database credentials.\n');
} else {
  console.log('✅ .env file already exists.\n');
}

// Create uploads directory
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  console.log('📁 Creating uploads directory...');
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(path.join(uploadsDir, 'thumbnails'), { recursive: true });
  console.log('✅ Uploads directory created.\n');
} else {
  console.log('✅ Uploads directory already exists.\n');
}

// Install dependencies
console.log('📦 Installing dependencies...');
try {
  execSync('npm install', { stdio: 'inherit' });
  console.log('✅ Dependencies installed successfully.\n');
} catch (error) {
  console.error('❌ Failed to install dependencies:', error.message);
  process.exit(1);
}

console.log('🎉 Setup completed successfully!\n');
console.log('📋 Next steps:');
console.log('1. Update .env file with your database credentials');
console.log('2. Create PostgreSQL database: CREATE DATABASE security_poc_db;');
console.log('3. Start the server: npm run dev');
console.log('4. Visit http://localhost:3000/api/docs for API documentation\n');

console.log('🛡️ Security features included:');
console.log('- Input validation with Joi and express-validator');
console.log('- SQL injection prevention with TypeORM');
console.log('- XSS protection with sanitization');
console.log('- File upload validation and scanning');
console.log('- Rate limiting and request throttling');
console.log('- Secure error handling');
console.log('- JWT authentication with blacklisting');
console.log('- Role-based authorization');
console.log('- Security headers with Helmet');
console.log('- CORS protection\n');
