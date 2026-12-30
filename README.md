# Orbit YouTube Editor

A browser video editor with automatic grading, captions and vertical highlight clips. Only import recordings you have permission to download and edit.

Deploy the included Dockerfile as a web service. For development with Node 24, run node prepare.mjs, npm ci, npm run build and npm start. The server accepts PORT and defaults to 8080. The first YouTube import fetches a checksum-verified yt-dlp binary if it is not cached.

The editable source uses src-, server- and tests- prefixes. prepare.mjs restores their directories and extracts the sample media and vision runtime. Edit the prefixed files and rerun preparation before rebuilding. Run npm test after preparation.
