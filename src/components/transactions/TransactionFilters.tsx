import React from 'react';

export interface TransactionFilterState {
  direction?: 'all' | 'inbound' | 'outbound';
  status?: 'all' | 'success' | 'pending' | 'failed';
  startDate?: string;
  endDate?: string;
}

export interface TransactionFiltersProps {
  filters: TransactionFilterState;
  onChange: (filters: TransactionFilterState) => void;
}

type Direction = NonNullable<TransactionFilterState['direction']>;
type Status = NonNullable<TransactionFilterState['status']>;

export const TransactionFilters: React.FC<TransactionFiltersProps> = ({ filters, onChange }) => {
  return (
    <div className="flex flex-wrap gap-4 p-4 bg-muted rounded-lg">
      <div>
        <label className="block text-xs font-medium text-muted-foreground">Direction</label>
        <select
          value={filters.direction || 'all'}
          onChange={(e) => onChange({ ...filters, direction: e.target.value as Direction })}
          className="mt-1 block rounded-md border border-input bg-background text-foreground shadow-sm sm:text-sm"
        >
          <option value="all">All Directions</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-medium text-muted-foreground">Status</label>
        <select
          value={filters.status || 'all'}
          onChange={(e) => onChange({ ...filters, status: e.target.value as Status })}
          className="mt-1 block rounded-md border border-input bg-background text-foreground shadow-sm sm:text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="success">Success</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
      </div>
      <div>
        <label className="block text-xs font-medium text-muted-foreground">Start Date</label>
        <input
          type="date"
          value={filters.startDate || ''}
          onChange={(e) => onChange({ ...filters, startDate: e.target.value })}
          className="mt-1 block rounded-md border border-input bg-background text-foreground shadow-sm sm:text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-medium text-muted-foreground">End Date</label>
        <input
          type="date"
          value={filters.endDate || ''}
          onChange={(e) => onChange({ ...filters, endDate: e.target.value })}
          className="mt-1 block rounded-md border border-input bg-background text-foreground shadow-sm sm:text-sm"
        />
      </div>
    </div>
  );
};
