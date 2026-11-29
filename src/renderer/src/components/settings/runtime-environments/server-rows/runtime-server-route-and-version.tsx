export function RuntimeServerRouteAndVersion({
  route,
  availableText,
  availableVersion,
  newerThanAppText
}: {
  route: string
  availableText: string | null
  availableVersion: string | null
  newerThanAppText: string | null
}) {
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 @max-[18rem]/server-row:gap-x-1 @max-[14rem]/server-row:gap-x-0.5 @max-[14rem]/server-row:text-2xs">
      {route ? <span className="max-w-full truncate">{route}</span> : null}
      {availableText ? (
        <span className="max-w-full truncate text-status-warning">
          {availableVersion ? (
            <>
              <span className="@max-[18rem]/server-row:hidden">{availableText}</span>
              <span className="@[18rem]/server-row:hidden">
                {route ? (
                  <span
                    aria-hidden
                    className="me-1 text-muted-foreground @max-[14rem]/server-row:me-0.5"
                  >
                    ·
                  </span>
                ) : null}
                {availableVersion}
              </span>
            </>
          ) : (
            availableText
          )}
        </span>
      ) : null}
      {newerThanAppText ? (
        <span className="max-w-full wrap-anywhere text-xs">{newerThanAppText}</span>
      ) : null}
    </span>
  )
}
