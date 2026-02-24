import { NextResponse } from "next/server"
import { r2, BUCKET } from "@/lib/r2"
import { ListObjectsV2Command } from "@aws-sdk/client-s3"

export async function GET() {
  try {
    const { Contents } = await r2.send(new ListObjectsV2Command({
      Bucket: BUCKET,
      Prefix: "hls/",
    }))

    if (!Contents) return NextResponse.json([])

    const trackNames = [
      ...new Set(
        Contents
          .map((item) => item.Key?.split("/")[1])
          .filter(Boolean)
      )
    ]

    return NextResponse.json(trackNames)
  } catch (err) {
    console.error(err)
    return NextResponse.json({ error: "Failed to fetch tracks" }, { status: 500 })
  }
}