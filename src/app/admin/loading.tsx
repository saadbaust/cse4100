/** As tall as the screen, so that the footer does not jump when the page arrives. */
export default function Loading() {
  return (
    <p role="status" className="min-h-dvh py-16 text-center text-muted">
      Loading…
    </p>
  );
}
