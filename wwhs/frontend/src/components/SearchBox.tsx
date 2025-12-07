import React, { useState } from 'react';

interface Props {
  onSearch: (q: string) => void;
  loading: boolean;
}

export default function SearchBox({ onSearch, loading }: Props) {
  const [value, setValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value.trim()) onSearch(value);
  };

  return (
    <form onSubmit={handleSubmit} className="mb-8">
      <div className="relative group">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="e.g. How do I receive healing?"
          className="w-full px-6 py-4 text-lg rounded-2xl border border-gray-200 shadow-sm focus:ring-4 focus:ring-blue-50 focus:border-blue-500 transition-all outline-none"
          disabled={loading}
        />
        <button
          type="submit"
          disabled={loading}
          className="absolute right-3 top-3 px-6 py-2 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50"
        >
          {loading ? 'Thinking...' : 'Ask Hagin'}
        </button>
      </div>
    </form>
  );
}
