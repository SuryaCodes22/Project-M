import { Search } from 'lucide-react';

// The app's one search bar: the icon and the border light up together while typing
export default function SearchInput({ value, onChange, placeholder = 'Search...', className = '' }) {
  return (
    <div className={`relative w-full group flex items-center ${className}`}>
      <div className="absolute left-5 z-10 flex items-center justify-center pointer-events-none">
        <Search size={18} className="text-[#6b7c8a] group-focus-within:text-[#0ea5e9] transition-colors duration-300" />
      </div>
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-12 bg-[#0f1418]/60 backdrop-blur-md border border-[#2a3136]/80 focus:border-[#0ea5e9]/50 focus:bg-[#13171a] rounded-[16px] pl-12 pr-6 text-[14px] font-medium text-white placeholder:text-[#6b7c8a] outline-none transition-all duration-300 shadow-sm focus:shadow-[0_0_15px_rgba(14,165,233,0.1)] hover:border-[#3e4850]"
      />
    </div>
  );
}
