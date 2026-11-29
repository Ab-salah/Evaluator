import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { aiEnabled, describeAiError, readShopName } from "@/lib/ai-vision";
import { bodyTooLarge, isSupportedMediaType, MAX_PHOTO_BYTES } from "@/lib/storage";
import { bad } from "@/lib/http";
import { DEMO_MODE } from "@/lib/demo/mode";
import { simulateShopName } from "@/lib/demo/simulate";

export async function POST(req: NextRequest) {
  const auth = await apiUser();
  if (auth.error) return auth.error;
  if (!(await aiEnabled())) return Response.json({ shopName: null, aiDisabled: true });

  if (bodyTooLarge(req.headers)) return bad("That photo is too large.", 413);
  const form = await req.formData();
  const image = form.get("image");
  if (!(image instanceof File)) return bad("image file is required");
  if (!isSupportedMediaType(image.type)) return bad(`Unsupported image type: ${image.type}`);
  if (image.size > MAX_PHOTO_BYTES) return bad("That photo is too large.", 413);

  try {
    const buffer = Buffer.from(await image.arrayBuffer());
    const shopName = DEMO_MODE
      ? await simulateShopName(buffer, String(form.get("demoSample") ?? ""))
      : await readShopName({ imageBase64: buffer.toString("base64"), mediaType: image.type });
    return Response.json({ shopName });
  } catch (err) {
    console.error("[shop-name] failed:", err);
    // A distinct status so the form can tell "the AI service failed" apart
    // from "the sign has no readable name".
    // Admins get the actionable reason; field users can't fix settings.
    const error =
      auth.user.role === "ADMIN"
        ? describeAiError(err)
        : "Automatic name reading isn't working right now, so please ask an admin to check the AI settings.";
    return Response.json({ error }, { status: 502 });
  }
}
