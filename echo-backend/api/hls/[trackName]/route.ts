import { NextResponse } from "next/server"
import { r2, BUCKET } from "@/lib/r2"
import { GetObjectCommand } from "@aws-sdk/client-s3"

export async function GET(req: Request, { params }: { params: Promise<{ trackName: string }> }) {
  const { trackName } = await params

  try {
    const response = await r2.send(new GetObjectCommand({
      Bucket: BUCKET,
      Key: `hls/${trackName}/master.m3u8`,
    }))

    const text = await response.Body?.transformToString()
    if (!text) return NextResponse.json({ error: "No file" }, { status: 500 })

    const lines = text.split("\n")
    const newLines = lines.map((line) => {
      const trimmed = line.trim()
      if (trimmed === "low.m3u8" || trimmed === "mid.m3u8" || trimmed === "high.m3u8") {
        return `/api/hls/${encodeURIComponent(trackName)}/${trimmed}`
      }
      return line
    })

    return new NextResponse(newLines.join("\n"), {
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Access-Control-Allow-Origin": "*",
      },
    })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: "Failed to load track" }, { status: 500 })
  }
}