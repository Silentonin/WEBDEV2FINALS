import { Badge } from 'react-bootstrap';

const COLORS = {
  Approved: 'success', Delivered: 'success', 'In Stock': 'success',
  Rejected: 'danger', Broken: 'danger', 'Out of Stock': 'danger',
  Pending: 'warning', 'Low Stock': 'warning',
  Expired: 'secondary',
};

export default function StatusBadge({ status }) {
  const bg = COLORS[status] ?? 'secondary';
  return <Badge bg={bg} text={bg === 'warning' ? 'dark' : undefined}>{status}</Badge>;
}
