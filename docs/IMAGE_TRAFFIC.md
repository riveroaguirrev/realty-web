# Property image traffic optimization

New uploads use a unique versioned directory containing a full photo, thumb.webp
(320 px longest side) and card.webp (960 px). All objects have a seven-day cache.
URLs are never overwritten. Existing API images arrays remain unchanged in shape.
The browser derives variant URLs only for this namespace; legacy URLs are untouched.
Missing derivatives fall back to the full photo.

Full publication images below 512 KiB retain their exact normalized bytes. Larger
images get a 2560 px, WebP quality 86 candidate only if at least 15% smaller.
The common upload validator and inventory/history image flows are unchanged.
Quality settings still require visual validation on representative customer photos
before production rollout; tests using the site's interior photo establish byte and
dimension behavior, not universal visual quality.

Photo sharing caches completed Blobs for ten minutes with a 32 MiB LRU limit,
shares in-flight downloads across selection changes, preserves selected order and
builds ZIPs from the prepared full files. Logout, account change, session loss and
cache clearing abort in-flight requests and purge stored Blobs. Native sharing
still receives prepared Files inside the final user click. Browser tests mock the
native share API; a real-device WhatsApp check remains necessary.

The property location map's code and instance load on first viewport intersection
(or explicit Ver mapa). Once mounted, scrolling and prop changes keep that instance.
The browser map-provider fixture measures this lifecycle without paid Mapbox calls.

## Existing photos

No schema migration is needed. Run a dry run against the intended environment:

    REALTY_ENV_FILE=.env.local TSX_TSCONFIG_PATH=packages/backend/tsconfig.json node --import tsx scripts/backfill-property-images.ts --limit=25

To apply, add --apply. Select the production environment file explicitly when
running against production. Keep the execution output: each prepared mapping
contains propertyId, previousUrl and newUrl for rollback. The backfill copies the
current full bytes unchanged, adds derivatives, and swaps the property URL in a
serializable transaction. Old objects and registrations are preserved.
Concurrent edits are checked before swapping. Failed or superseded new uploads
remain subject to the pre-existing orphan cleanup; no cleanup job is started.

Rollback: restore previousUrl in the affected property's images array using the
recorded mapping. The old photo remains available. Do not delete either version
while it may be referenced by a cached client.

## Validation and cost interpretation

Run npm run test:auth, frontend/backend type-check and lint, and
npm run test:auth:e2e in the isolated Docker environment. The quality workflow
also runs five component browser tests for gallery loading, selected files,
ZIP generation, cache clearing, fallback, and map lifecycle.

Local results after recovery: 36 existing checks plus eight new image checks
passed; frontend/backend type checks, lint, frontend production build and browser
fixture compilation passed. The five browser tests could not launch Chrome under
the local sandbox (SIGABRT/EPERM); isolated integration was blocked by access to
the Docker socket. These remain pending and are configured in the quality workflow.

Compression sample: the existing 2000 x 667 interior asset was decoded to a
2,374,627-byte PNG fixture. The full WebP candidate was 200,796 bytes, thumbnail
6,506 bytes and card 52,462 bytes. Full-size PSNR against that PNG was 42.26 dB;
a side-by-side visual check showed no obvious difference at the inspected size.
The already-small original WebP was kept byte-for-byte unchanged. This is one
test fixture, not representative production traffic or proof for every photo.

Reduced transferred bytes save quota immediately. They reduce the bill only when
the relevant included transfer allowance would otherwise be exceeded. Derivatives
add storage and upload CPU; measure both when calculating net savings.
