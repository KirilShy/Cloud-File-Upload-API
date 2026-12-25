# Cloud File Upload API

A small service that stores files for other applications in a private S3 bucket. The bucket is never opened to the public: every download goes through a signed link that expires.

Built with Express, the AWS SDK v3 and PostgreSQL (optional, for listing files).

## Two ways to upload

| | Through the API | Straight to S3 |
|---|---|---|
| Call | `POST /api/files/upload` | `POST /api/files/presign`, then `PUT` to the returned URL |
| File passes through the server | yes, held in memory | no |
| Size limit | `MAX_FILE_SIZE_MB` | none enforced by this service |
| Appears in the file list | yes | no |

The first is the default choice. The second suits large files, at the price shown in the table.

## Run it

You need Docker and an S3 bucket.

```bash
git clone https://github.com/KirilShy/Cloud-File-Upload-API.git
cd Cloud-File-Upload-API
cp .env.example .env        # AWS settings and a long random JWT_SECRET
docker compose up --build   # http://localhost:4001
```

The API only verifies tokens; the application that calls it issues them. For a quick try, make one yourself with the same secret:

```bash
npm install
node -e "console.log(require('jsonwebtoken').sign({ id: 'me' }, process.argv[1], { expiresIn: '1h' }))" "your JWT_SECRET"

curl -H "Authorization: Bearer TOKEN" -F file=@photo.jpg http://localhost:4001/api/files/upload
```

## API

| Method | Path | What it does |
|---|---|---|
| POST | `/api/files/upload` | Stores the multipart field `file`. Optional `context` and `ref_id` tie it to a record in your application. |
| POST | `/api/files/presign` | Takes `filename` and `contentType`, returns an upload URL valid for 5 minutes. |
| GET | `/api/files/:fileId` | Returns a signed download link. |
| GET | `/api/files` | Lists files. Filters: `context`, `ref_id`. Paging: `limit`, `offset`. |
| DELETE | `/api/files/:fileId` | Removes the file. |
| GET | `/api/health` | Checks S3 and the database. No token needed. |

Accepted types: JPEG, PNG, GIF, WebP, PDF, TXT, DOC, DOCX, ZIP. The check uses the type the client declares, not the file's contents.

## Settings

| Variable | Default | |
|---|---|---|
| `AWS_REGION`, `AWS_BUCKET_NAME` | | required |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | | required |
| `JWT_SECRET` | | required unless authentication is off |
| `REQUIRE_AUTH` | `true` | `false` turns authentication off, for local use only |
| `DATABASE_URL` | | without it files work but cannot be listed; add `?sslmode=require` if your database needs SSL |
| `MAX_FILE_SIZE_MB` | `10` | |
| `SIGNED_URL_EXPIRES` | `3600` | seconds |
| `CORS_ORIGINS` | localhost | comma-separated |

Keep "Block all public access" on for the bucket. The IAM user needs only this:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::YOUR-BUCKET" },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::YOUR-BUCKET/uploads/*" }
  ]
}
```

## Tests

```bash
npm test
```

S3 is replaced by a stub, so no AWS account is needed. Set `DATABASE_URL` to a test database to include the metadata test.

## What to know before using it

- It is meant to sit behind your own backend. Any caller with a valid token can read, list and remove every file; there is no ownership per user.
- If saving the metadata fails, the upload still succeeds and the file is missing from the list. The failure is only logged.
- Files are not scanned for viruses.
