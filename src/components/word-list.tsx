/** The words in double brackets that the app can fill in. */
export function WordList({ words }: { words: readonly string[] }) {
  return (
    <p className="text-xs wrap-anywhere text-muted">
      You can use:{" "}
      {words.map((word) => (
        <code key={word} className="mr-2 inline-block text-ink">
          {`{{${word}}}`}
        </code>
      ))}
    </p>
  );
}
