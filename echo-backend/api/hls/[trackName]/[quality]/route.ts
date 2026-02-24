import { NextResponse } from "next/server"
import { r2, BUCKET } from "@/lib/r2"
import { GetObjectCommand } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

export async function GET(
  req: Request,
  { params }: { params: Paromise<{ trackName: string; quality: string }> }
) {
  const { trackName, quality } = await params

  try {
    const response = await r2.send(new GetObjectCommand({
      Bucket: BUCKET,
      Key: `hls/${trackName}/${quality}`,
    }))

    const text = await response.Body?.transformToString()
    if (!text) return NextResponse.json({ error: "No file" }, { status: 500 })

    const lines = text.split("\n")
    const newLines = await Promise.all(
      lines.map(async (line) => {
        if (line.trim().endsWith(".ts")) {
          const signedUrl = await getSignedUrl(
            r2,
            new GetObjectCommand({
              Bucket: BUCKET,
              Key: `hls/${trackName}/${line.trim()}`,
            }),
            { expiresIn: 3600 }
          )
          return signedUrl
        }
        return line
      })
    )

    return new NextResponse(newLines.join("\n"), {
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl",
        "Access-Control-Allow-Origin": "*",
      },
    })
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: "Failed to load quality" }, { status: 500 })
  }
}