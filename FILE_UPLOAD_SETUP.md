# File Upload Setup Guide

The backend is now configured to handle file uploads using Cloudinary. Follow these steps to complete the setup:

## 1. Create a Cloudinary Account

1. Go to [Cloudinary Sign Up](https://cloudinary.com/users/register/free)
2. Sign up for a **FREE** account (no credit card required)
3. Confirm your email address
4. You'll be taken to the Cloudinary Dashboard

## 2. Get Your Cloudinary Credentials

Once logged in to your Cloudinary Dashboard:

1. Look for the **Account Details** section (usually at the top)
2. Copy these three values:
   - **Cloud Name**
   - **API Key**
   - **API Secret** (click "Reveal" to see it)

## 3. Update Your .env File

1. Create or update `.env` file in `/formflow-api/` directory:

```bash
# Copy from .env.example if you don't have .env yet
cp .env.example .env
```

2. Add your Cloudinary credentials to `.env`:

```bash
# Cloudinary (for file uploads)
CLOUDINARY_CLOUD_NAME=your-actual-cloud-name
CLOUDINARY_API_KEY=your-actual-api-key
CLOUDINARY_API_SECRET=your-actual-api-secret
```

**⚠️ IMPORTANT:** Replace the placeholder values with your actual Cloudinary credentials!

## 4. Restart Your Backend

```bash
# If using Docker
make restart

# Or if running locally
cd formflow-api
npm run dev
```

## 5. Test the Upload

You can test the upload endpoint using curl:

```bash
curl -X POST http://localhost:3000/api/public/upload \
  -F "file=@/path/to/your/test-file.pdf"
```

Expected response:
```json
{
  "url": "https://res.cloudinary.com/your-cloud/image/upload/v1234567890/formflow-uploads/filename.pdf",
  "filename": "test-file.pdf"
}
```

## 6. How It Works

### Upload Flow:
1. User selects a file in the form
2. Frontend validates file (size, type)
3. When form is submitted:
   - File is uploaded to `POST /api/public/upload`
   - Backend uploads to Cloudinary
   - Cloudinary returns a permanent URL
   - Form submission includes the file URL (not the actual file)

### File Storage:
- Files are stored in Cloudinary under folder: `formflow-uploads/`
- Files are publicly accessible via CDN
- Free tier: 25 GB storage + 25 GB bandwidth/month

### File Limits:
- **Max file size**: 50 MB (configurable in `public.controller.ts`)
- **File types**: All types supported (PDF, images, documents, etc.)
- **Validation**: Both frontend and backend validate files

## 7. Cloudinary Dashboard

Access your uploaded files:
1. Log in to [Cloudinary Console](https://console.cloudinary.com)
2. Go to **Media Library**
3. Find the `formflow-uploads` folder
4. See all uploaded files, their URLs, and metadata

## 8. Optional: Configure File Upload Settings

### Change Upload Folder:
Edit `formflow-api/src/public/cloudinary.service.ts`:
```typescript
{
  folder: 'your-custom-folder-name', // Change this
  resource_type: 'auto',
}
```

### Change Max File Size:
Edit `formflow-api/src/public/public.controller.ts`:
```typescript
const maxSize = 50 * 1024 * 1024; // Change 50 to your desired MB
```

### Restrict File Types:
Add validation in the upload endpoint:
```typescript
const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf'];
if (!allowedTypes.includes(file.mimetype)) {
  throw new BadRequestException('File type not allowed');
}
```

## 9. Troubleshooting

### "File upload failed" error:
- Check that Cloudinary credentials are correct in `.env`
- Restart the backend after updating `.env`
- Check Cloudinary dashboard for usage limits

### "No file provided" error:
- Ensure frontend is sending `multipart/form-data`
- Check the file field name is `file`

### CORS errors:
- Ensure `CORS_ORIGIN` in `.env` includes your frontend URL
- Check browser console for specific CORS errors

## 10. Production Considerations

Before deploying to production:

1. **Environment Variables**: Add Cloudinary credentials to your production environment
2. **File Scanning**: Consider adding virus/malware scanning
3. **Private Files**: Use signed URLs for sensitive files
4. **Monitoring**: Monitor Cloudinary usage in the dashboard
5. **Backup**: Enable Cloudinary backup features

## Need Help?

- [Cloudinary Documentation](https://cloudinary.com/documentation)
- [Cloudinary Node.js SDK](https://cloudinary.com/documentation/node_integration)
- Check `formflow-api/src/public/cloudinary.service.ts` for implementation details
