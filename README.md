# FormFlow API

Backend API for FormFlow - a Typeform-like conversational form builder SaaS.

## Tech Stack

- **Framework**: NestJS
- **Database**: Neon PostgreSQL with TypeORM
- **Authentication**: Passport JWT
- **Validation**: class-validator, class-transformer
- **Password Hashing**: bcryptjs
- **Slug Generation**: nanoid

## Features

- User authentication (register, login, JWT-based auth)
- Form CRUD operations
- Drag-and-drop form builder support
- Public form submission endpoint
- Response management
- Auto-increment view and response counts

## Prerequisites

- Node.js 18+ and pnpm
- Neon PostgreSQL database

## Setup

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Environment Configuration

Create a `.env` file in the root directory:

```bash
cp .env.example .env
```

Edit `.env` with your configuration:

```env
# Database - Get from Neon Console
DATABASE_URL=postgresql://user:pass@ep-xxx.region.aws.neon.tech/formflow?sslmode=require

# JWT Secret - Generate a secure random string
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production
JWT_EXPIRES_IN=7d

# Server
PORT=3000
NODE_ENV=development

# CORS - Frontend URL
CORS_ORIGIN=http://localhost:5173
```

### 3. Database Setup

The application will automatically create tables on first run when `synchronize: true` is set in development mode.

**⚠️ Important**: For production, set `synchronize: false` and use TypeORM migrations.

## Running the Application

### Development Mode

```bash
pnpm dev
```

The API will be available at `http://localhost:3000/api`

### Production Mode

```bash
pnpm build
pnpm start:prod
```

## API Endpoints

### Authentication

- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `GET /api/auth/me` - Get current user (protected)

### Forms (Protected)

- `GET /api/forms` - List user's forms
- `POST /api/forms` - Create new form
- `GET /api/forms/:id` - Get form by ID
- `PUT /api/forms/:id` - Update form
- `DELETE /api/forms/:id` - Delete form
- `POST /api/forms/:id/publish` - Publish form
- `POST /api/forms/:id/duplicate` - Duplicate form

### Responses (Protected)

- `GET /api/forms/:formId/responses` - List form responses
- `GET /api/forms/:formId/responses/:id` - Get single response
- `DELETE /api/forms/:formId/responses/:id` - Delete response

### Public

- `GET /api/public/forms/:slug` - Get published form by slug
- `POST /api/public/forms/:slug/submit` - Submit form response

## Database Schema

### Users

- id (uuid, primary key)
- email (unique)
- password (hashed)
- name
- avatarUrl
- plan (enum: free, pro, business)
- createdAt, updatedAt

### Forms

- id (uuid, primary key)
- userId (foreign key)
- title
- description
- slug (unique, auto-generated)
- schema (jsonb) - form fields and ending configuration
- settings (jsonb) - theme and display settings
- status (enum: draft, published, closed)
- responseCount, viewCount
- createdAt, updatedAt

### Responses

- id (uuid, primary key)
- formId (foreign key)
- answers (jsonb)
- metadata (jsonb)
- isComplete
- submittedAt
- createdAt

## Project Structure

```
formflow-api/
├── src/
│   ├── auth/              # Authentication module
│   │   ├── dto/
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   ├── auth.module.ts
│   │   ├── jwt.strategy.ts
│   │   └── jwt-auth.guard.ts
│   ├── users/             # Users module
│   │   ├── user.entity.ts
│   │   ├── users.service.ts
│   │   └── users.module.ts
│   ├── forms/             # Forms module
│   │   ├── dto/
│   │   ├── form.entity.ts
│   │   ├── forms.controller.ts
│   │   ├── forms.service.ts
│   │   └── forms.module.ts
│   ├── responses/         # Responses module
│   │   ├── response.entity.ts
│   │   ├── responses.controller.ts
│   │   ├── responses.service.ts
│   │   └── responses.module.ts
│   ├── public/            # Public API module
│   │   ├── dto/
│   │   ├── public.controller.ts
│   │   ├── public.service.ts
│   │   └── public.module.ts
│   ├── app.module.ts
│   └── main.ts
├── .env.example
├── package.json
└── README.md
```

## Security Notes

- Passwords are hashed using bcryptjs (10 rounds)
- JWT tokens expire after 7 days by default
- CORS is configured to only allow requests from the frontend origin
- Input validation using class-validator
- SQL injection protection via TypeORM parameterized queries

## Development Tips

1. **Auto-save**: The frontend implements auto-save with a 2-second debounce
2. **Slug Generation**: Form slugs are auto-generated using nanoid (10 characters)
3. **Error Handling**: All endpoints include proper error handling with appropriate HTTP status codes
4. **Type Safety**: TypeScript is used throughout for type safety

## License

MIT
