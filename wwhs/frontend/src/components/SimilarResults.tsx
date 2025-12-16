import { SearchResult } from '../api';

interface Props {
  results: SearchResult[];
  onPlay: (r: SearchResult) => void;
}

export default function SimilarResults({ results, onPlay }: Props) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-4">
        Also Relevant
      </h4>
      <div className="space-y-3">
        {results.map((r, index) => (
          <div
            key={`${r.file}-${r.start_seconds}-${index}`}
            onClick={() => onPlay(r)}
            className="flex items-center justify-between p-4 bg-white rounded-xl border border-gray-100 hover:bg-gray-50 cursor-pointer transition-colors"
          >
            <div className="flex-1 min-w-0 mr-4">
              <p className="text-sm text-gray-800 font-medium truncate">
                {r.summary || r.text.slice(0, 150)}
              </p>
              <div className="text-xs text-gray-500 mt-1 flex gap-2">
                <span>{r.start_time}</span>
                <span>-</span>
                <span className="truncate">{r.series || r.file}</span>
              </div>
            </div>
            <button className="text-gray-400 hover:text-blue-600">
              <svg className="w-8 h-8 fill-current" viewBox="0 0 24 24"><path d="M10 8.64L15.27 12 10 15.36V8.64M8 5v14l11-7L8 5z"/></svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
