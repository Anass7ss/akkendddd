import { NextResponse } from "next/server"
import { r2, BUCKET } from "@/lib/r2"
import { PutObjectCommand } from "@aws-sdk/client-s3"
import fs from "fs"
import path from "path"
import { mkdir } from "fs/promises"
import { execSync } from "child_process"
export const maxDuration = 300

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "200mb",
    },
  },
}

export async function POST(req: Request) {
  try {
    const data = await req.formData()
    const file = data.get("file") as File

    if (!file) return NextResponse.json({ error: "No file uploaded" }, { status: 400 })

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const trackName = path.parse(file.name).name
    const safeName = trackName.replace(/[^a-zA-Z0-9]/g, "_")

    // --- 1️⃣ Upload MP3 brut ---
    await r2.send(new PutObjectCommand({
      Bucket: BUCKET,
      Key: `raw/${file.name}`,
      Body: buffer,
      ContentType: "audio/mpeg",
    }))

    // --- 2️⃣ Dossier temporaire local ---
    const tempDir = path.join(process.cwd(), "tmp", safeName)
    if (!fs.existsSync(tempDir)) await mkdir(tempDir, { recursive: true })

    const tempMp3Path = path.join(tempDir, `${safeName}.mp3`)
    await fs.promises.writeFile(tempMp3Path, buffer)

    // --- 3️⃣ Conversion HLS Adaptatif ---
    const hlsDir = path.join(tempDir, "hls")
    if (!fs.existsSync(hlsDir)) await mkdir(hlsDir, { recursive: true })

    execSync(`ffmpeg -y -i "${tempMp3Path}" \
      -map 0:a -b:a 64k -f hls -hls_time 10 -hls_list_size 0 -start_number 0 \
      -hls_segment_filename "${hlsDir}/low%d.ts" "${hlsDir}/low.m3u8" \
      -map 0:a -b:a 128k -f hls -hls_time 10 -hls_list_size 0 -start_number 0 \
      -hls_segment_filename "${hlsDir}/mid%d.ts" "${hlsDir}/mid.m3u8" \
      -map 0:a -b:a 320k -f hls -hls_time 10 -hls_list_size 0 -start_number 0 \
      -hls_segment_filename "${hlsDir}/high%d.ts" "${hlsDir}/high.m3u8"`)

    // --- 4️⃣ Créer le master.m3u8 ---
    const masterContent = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"
low.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"
mid.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"
high.m3u8`

    fs.writeFileSync(path.join(hlsDir, "master.m3u8"), masterContent)

    // --- 5️⃣ Upload HLS vers R2 ---
    const hlsFiles = fs.readdirSync(hlsDir).filter(f =>
      f.endsWith(".ts") || f.endsWith(".m3u8")
    )

    for (const f of hlsFiles) {
      const filePath = path.join(hlsDir, f)
      if (!fs.existsSync(filePath)) continue
      const content = fs.readFileSync(filePath)
      await r2.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: `hls/${trackName}/${f}`,
        Body: content,
        ContentType: f.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t",
      }))
    }

    // --- Nettoyage local ---
    fs.rmSync(tempDir, { recursive: true, force: true })

    return NextResponse.json({ success: true, track: trackName })
  } catch (err) {
    console.error("FULL ERROR:", err)
    return NextResponse.json({ error: "Upload/Conversion failed" }, { status: 500 })
  }
}