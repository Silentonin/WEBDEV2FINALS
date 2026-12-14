import { Pagination } from 'react-bootstrap';

export default function Pager({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  return (
    <Pagination className="justify-content-center mt-3">
      <Pagination.Prev disabled={page <= 1} onClick={() => onChange(page - 1)} />
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
        <Pagination.Item key={p} active={p === page} onClick={() => onChange(p)}>
          {p}
        </Pagination.Item>
      ))}
      <Pagination.Next disabled={page >= totalPages} onClick={() => onChange(page + 1)} />
    </Pagination>
  );
}
