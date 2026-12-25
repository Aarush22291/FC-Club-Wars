"use client";
export function ListPagination({
  offset,
  limit,
  nextOffset,
  loading,
  onChange,
}: {
  offset: number;
  limit: number;
  nextOffset: number | null;
  loading: boolean;
  onChange: (offset: number) => void;
}) {
  return (
    <div className="row" aria-label="Page navigation">
      <button
        type="button"
        disabled={loading || offset === 0}
        onClick={() => onChange(Math.max(0, offset - limit))}
      >
        Previous
      </button>
      <span>Page {Math.floor(offset / limit) + 1}</span>
      <button
        type="button"
        disabled={loading || nextOffset === null}
        onClick={() => {
          if (nextOffset !== null) onChange(nextOffset);
        }}
      >
        Next
      </button>
    </div>
  );
}
