const { DataSource } = require('typeorm');
require('dotenv').config();

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT) || 5432,
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'security_poc_db',
  synchronize: process.env.NODE_ENV === 'development',
  logging: false,
  entities: [
    require('../entities/User').UserSchema,
    require('../entities/Post').PostSchema,
    require('../entities/Comment').CommentSchema,
    require('../entities/FileUpload').FileUploadSchema
  ],
  migrations: [__dirname + '/../migrations/*.js'],
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

module.exports = AppDataSource;
