import { NextRequest, after } from "next/server";
import { prisma } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai-vision";
import { bodyTooLarge, isSupportedMediaType, MAX_PHOTO_BYTES, saveSubmissionImage } from "@/lib/storage";
import { scoreSubmission, UNNAMED_SHOP } from "@/lib/scoring-job";
import { bad } from "@/lib/http";
import { DEMO_MODE } from "@/lib/demo/mode";
import { DEMO_SAMPLES } from "@/lib/demo/catalog";

function optionalCoordinate(value: FormDataEntryValue | null, limit: number): number | undefined | null {
  if (value === null || String(value).trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim() || undefined;

/**
 * The shop a typed name refers to. When exactly one shop has that name it is
 * the same shop, code or not; when several do (e.g. branches with their own
 * codes), only one without a code is reused, so branches never get mixed up.
 * A city tells same-named shops in different areas apart (surveys record
 * shops per area).
 */
async function shopNamed(name: string, city?: string | null) {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const matches = await prisma.shop.findMany({
    where: { name: { equals: name, mode: "insensitive" } },
    select: { id: true, code: true, city: true },
    orderBy: { createdAt: "asc" },
  });
  const known = city ? matches.filter((m) => !m.city || same(m.city, city)) : matches;
  const here = city ? known.filter((m) => m.city && same(m.city, city)) : [];
  if (here.length > 0) return here.find((m) => m.code === null) ?? here[0];
  return known.length === 1 ? known[0] : (known.find((m) => m.code === null) ?? null);
}

/**
 * Saves the photo and answers straight away; AI scoring runs in the
 * background (after the response) so a rep can move on to the next shop.
 * The audit page polls until the score lands.
 */
export async function POST(req: NextRequest) {
  const auth = await apiUser();
  if (auth.error) return auth.error;

  if (bodyTooLarge(req.headers)) return bad("That photo is too large. Retake it or pick a smaller one.", 413);
  const form = await req.formData();
  // Demo sample photos carry their shop's name, in case the field was cleared.
  const sample = DEMO_MODE ? DEMO_SAMPLES.find((x) => x.slug === text(form, "demoSample")) : undefined;
  const shopName = text(form, "shopName") ?? sample?.name;
  const shopCode = text(form, "shopCode");
  const region = text(form, "region");
  const city = text(form, "city");
  const locationLabel = text(form, "locationLabel");
  const latitude = optionalCoordinate(form.get("latitude"), 90);
  const longitude = optionalCoordinate(form.get("longitude"), 180);
  const image = form.get("image");

  if (!shopName && !(await aiEnabled())) return bad("Enter the shop's name.");
  if (latitude === null || longitude === null) return bad("latitude/longitude must be valid coordinates");
  if (!(image instanceof File)) return bad("Add a photo of the shop front.");
  if (!isSupportedMediaType(image.type)) return bad(`Unsupported image type: ${image.type}. Use JPEG, PNG or WebP.`);
  if (image.size > MAX_PHOTO_BYTES) return bad("That photo is too large. Retake it or pick a smaller one.", 413);

  const imagePath = await saveSubmissionImage(Buffer.from(await image.arrayBuffer()), image.type);

  const name = shopName ?? UNNAMED_SHOP;
  const shop = shopCode
    ? await prisma.shop.upsert({ where: { code: shopCode }, update: {}, create: { name, code: shopCode, region, city } })
    : shopName
      ? ((await shopNamed(shopName, city)) ?? (await prisma.shop.create({ data: { name, region, city } })))
      : await prisma.shop.create({ data: { name, region, city } });

  const submission = await prisma.submission.create({
    data: {
      shopId: shop.id,
      submittedById: auth.user.id,
      imagePath,
      latitude,
      longitude,
      locationLabel,
      status: "PENDING",
    },
  });

  after(() => scoreSubmission(submission.id));

  return Response.json({ submission: { id: submission.id } }, { status: 201 });
}
