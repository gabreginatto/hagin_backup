import { SearchResult } from '../api';

interface Props {
  result: SearchResult;
  onPlay: () => void;
}

export default function AnswerCard({ result, onPlay }: Props) {
  return (
    <div
      onClick={onPlay}
      className="bg-white p-6 rounded-2xl shadow-sm border border-blue-100 cursor-pointer hover:shadow-md hover:border-blue-300 transition-all group"
    >
      <div className="flex items-start justify-between mb-4">
        <div>
          <span className="text-xs font-bold tracking-wider text-blue-600 uppercase mb-1 block">
            Best Match ({Math.round(result.score * 100)}%)
          </span>
          <h3 className="text-lg font-semibold text-gray-900 leading-tight group-hover:text-blue-700">
            Hear it from Hagin
          </h3>
        </div>
        <div className="bg-blue-50 text-blue-600 p-3 rounded-full group-hover:bg-blue-600 group-hover:text-white transition-colors">
          <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
        </div>
      </div>

      <p className="text-gray-700 text-lg leading-relaxed mb-4 font-serif italic border-l-4 border-blue-200 pl-4">
        {result.summary || `"${result.text.slice(0, 200)}..."`}
      </p>

      <div className="flex items-center text-sm text-gray-500 gap-4">
        <span className="flex items-center gap-1">
          {result.start_time}
        </span>
        <span className="flex items-center gap-1 truncate max-w-[200px]" title={result.file}>
          {result.series || "Single Message"}
        </span>
      </div>
    </div>
  );
}
