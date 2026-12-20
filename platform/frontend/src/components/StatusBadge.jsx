const CLASS_MAP = {
  pending: 'badge badge-pending',
  approved: 'badge badge-approved',
  rejected: 'badge badge-rejected',
}

export default function StatusBadge({ status, label }) {
  return <span className={CLASS_MAP[status] || 'badge'}>{label || status}</span>
}
