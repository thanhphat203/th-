import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Layout, PenTool, Image as ImageIcon, Type, 
  Trash2, Save, X, ChevronLeft, Menu, 
  Share2, Clock, Eye, Lock, List,
  Minus, Plus, ArrowUp, Mail, Facebook, Twitter, Send,
  Moon, Sun, TrendingUp, ExternalLink, ChevronRight, Star
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, signInAnonymously, onAuthStateChanged, 
  signInWithCustomToken
} from 'firebase/auth';
import { 
  getFirestore, collection, addDoc, updateDoc, 
  deleteDoc, doc, onSnapshot, serverTimestamp 
} from 'firebase/firestore';

// --- 1. CẤU HÌNH & HẰNG SỐ ---

const CUSTOM_LINKS = {
    register: "https://your-registration-link.com",
    facebook: "https://facebook.com/yourpage",
    twitter: "https://twitter.com/yourhandle",
    telegram: "https://t.me/yourchannel",
    ads_banner: "#"
};

const CATEGORIES = ['Tất cả', 'Người mới', 'Chuyên sâu', 'Góc nhìn', 'Tin tức', 'Thị trường'];
const DEFAULT_COVER = "https://images.unsplash.com/photo-1621761191319-c6fb62004040?auto=format&fit=crop&q=80&w=1000";

// --- CẤU HÌNH FIREBASE (DUAL MODE FIX) ---
const getFirebaseConfig = () => {
    if (typeof __firebase_config !== 'undefined') {
        return JSON.parse(__firebase_config);
    }
    return {
        apiKey: "YOUR_API_KEY",
        authDomain: "YOUR_PROJECT.firebaseapp.com",
        projectId: "YOUR_PROJECT",
        storageBucket: "YOUR_PROJECT.appspot.com",
        messagingSenderId: "YOUR_SENDER_ID",
        appId: "YOUR_APP_ID"
    };
};

const firebaseConfig = getFirebaseConfig();
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// FIX LỖI FIREBASE INVALID COLLECTION: Xử lý appId để không chứa ký tự đặc biệt '/'
const rawAppId = typeof __app_id !== 'undefined' ? __app_id : 'khong-trung-thi-trat-v1';
const appId = rawAppId.replace(/\//g, '_'); // Thay thế dấu gạch chéo bằng gạch dưới

// --- 2. INTERFACES ---

interface ContentBlock {
  id: string;
  type: 'text' | 'image' | 'quote';
  value: string;
  caption?: string | null;
}

interface ViewConfig {
    base: number;
    daily: number;
    cap: number;
}

interface Article {
  id: string;
  title: string;
  excerpt: string;
  category: string;
  coverImage: string;
  author: string;
  content: ContentBlock[];
  createdAt: any;
  viewConfig?: ViewConfig;
}

// --- 3. HELPER FUNCTIONS ---

const generateId = () => Math.random().toString(36).substr(2, 9);
const randomInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1) + min);

const formatDate = (timestamp: any) => {
  if (!timestamp) return 'Vừa xong';
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
};

const calculateDisplayViews = (article: Article) => {
    if (!article.createdAt) return 0;
    let config = article.viewConfig;
    if (!config) {
        const seed = article.id.charCodeAt(0) + article.id.charCodeAt(article.id.length - 1);
        config = { base: 1000 + (seed * 100), daily: 200 + (seed % 300), cap: 141000 + (seed * 1000) };
    }
    const createdDate = article.createdAt.toDate ? article.createdAt.toDate() : new Date(article.createdAt);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - createdDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)); 
    let calculated = config.base + (diffDays * config.daily);
    if (calculated > config.cap) calculated = config.cap;
    return new Intl.NumberFormat('vi-VN').format(calculated);
};

const calculateReadingTime = (blocks: ContentBlock[]) => {
  const text = blocks.reduce((acc, block) => acc + (block.value || '') + ' ', '');
  const words = text.trim().split(/\s+/).length;
  return Math.ceil(words / 200);
};

const handleShare = (platform: 'facebook' | 'twitter' | 'copy', title: string) => {
    const url = window.location.href; 
    const width = 600;
    const height = 400;
    const left = (window.innerWidth - width) / 2;
    const top = (window.innerHeight - height) / 2;
    const opts = `status=1,width=${width},height=${height},top=${top},left=${left}`;

    if (platform === 'facebook') window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, 'facebook-share', opts);
    else if (platform === 'twitter') window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`, 'twitter-share', opts);
    else if (platform === 'copy') {
        try {
            const textArea = document.createElement("textarea");
            textArea.value = url;
            textArea.style.position = "fixed";
            textArea.style.left = "-9999px";
            textArea.style.top = "0";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            if (successful) alert('Đã sao chép liên kết bài viết!');
            else throw new Error('Copy command failed');
        } catch (err) {
            alert('Không thể tự động sao chép. Vui lòng copy thủ công từ thanh địa chỉ.');
        }
    }
};

// --- 4. SUB-COMPONENTS ---

const Logo = ({ darkMode, className = "" }: { darkMode: boolean, className?: string }) => (
  <div className={`flex flex-col md:flex-row md:items-center gap-0 md:gap-2 font-black tracking-tighter leading-none select-none cursor-pointer ${className}`}>
    <span className={`text-xl md:text-3xl uppercase ${darkMode ? 'text-white' : 'text-gray-900'} drop-shadow-sm`}>
      KHÔNG TRÚNG
    </span>
    <span className="text-xl md:text-3xl uppercase text-red-600 drop-shadow-sm">
      THÌ TRẬT
    </span>
  </div>
);

const Navbar = ({ 
    setView, setSelectedCategory, selectedCategory, darkMode, setDarkMode, isAdmin, setShowAdminLogin 
}: any) => (
    <nav className={`sticky top-0 z-40 border-b transition-colors duration-300 ${darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200 shadow-sm'}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-20">
          <div onClick={() => { setView('home'); setSelectedCategory('Tất cả'); }}>
            <Logo darkMode={darkMode} />
          </div>
          <div className="hidden md:flex space-x-6">
            {CATEGORIES.map(cat => (
              <button key={cat} onClick={() => { setSelectedCategory(cat); setView('home'); }}
                className={`font-bold text-sm transition-colors uppercase tracking-wide ${selectedCategory === cat ? 'text-yellow-500 border-b-2 border-yellow-500' : darkMode ? 'text-gray-400 hover:text-yellow-400' : 'text-gray-600 hover:text-yellow-600'}`}>
                {cat}
              </button>
            ))}
          </div>
          <div className="flex items-center space-x-4">
             <button onClick={() => setDarkMode(!darkMode)} className={`p-2 rounded-full transition-colors ${darkMode ? 'text-yellow-400 hover:bg-gray-800' : 'text-gray-500 hover:bg-gray-100'}`}>
                {darkMode ? <Sun size={20}/> : <Moon size={20}/>}
            </button>
            {isAdmin && (
               <button onClick={() => setView('admin')} className={`p-2 rounded-full ${darkMode ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'}`} title="Quản trị CMS">
               <Layout size={20} />
             </button>
            )}
          </div>
        </div>
      </div>
    </nav>
);

const ArticleCard = ({ article, featured = false, setActiveArticle, setView, darkMode }: any) => (
    <div className={`group cursor-pointer flex flex-col ${featured ? 'md:grid md:grid-cols-2 md:gap-8 mb-12' : 'mb-8'}`}
      onClick={() => { setActiveArticle(article); setView('article'); }}>
      <div className={`relative overflow-hidden rounded-lg bg-gray-100 ${featured ? 'h-80' : 'h-48 mb-3'}`}>
        <img src={article.coverImage || DEFAULT_COVER} alt={article.title} className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-500"/>
        <div className="absolute top-2 left-2 md:top-4 md:left-4">
             <span className="bg-yellow-400 text-gray-900 text-[10px] md:text-xs font-bold px-2 py-1 rounded uppercase shadow-sm">{article.category}</span>
        </div>
      </div>
      <div className={`flex flex-col justify-center`}>
        <h3 className={`font-bold transition-colors leading-snug ${featured ? 'text-3xl mb-3' : 'text-lg mb-2'} ${darkMode ? 'text-gray-100 group-hover:text-yellow-400' : 'text-gray-900 group-hover:text-yellow-600'}`}>{article.title}</h3>
        <p className={`${darkMode ? 'text-gray-400' : 'text-gray-600'} ${featured ? 'text-base line-clamp-4' : 'text-sm line-clamp-2'}`}>{article.excerpt}</p>
        <div className="mt-4 flex items-center text-xs text-gray-500 font-medium">
            <span className="flex items-center"><Clock size={12} className="mr-1"/> {formatDate(article.createdAt)}</span>
            <span className="mx-2">•</span>
            <span className="flex items-center"><Eye size={12} className="mr-1"/> {calculateDisplayViews(article)}</span>
        </div>
      </div>
    </div>
);

const HomeView = ({ articles, loading, selectedCategory, setSelectedCategory, setActiveArticle, setView, darkMode }: any) => {
    const filteredArticles = selectedCategory === 'Tất cả' ? articles : articles.filter((a: Article) => a.category === selectedCategory);
    const featuredArticle = filteredArticles[0];
    const recentArticles = filteredArticles.slice(1, 5);
    const sideArticles = articles.slice(0, 5);

    return (
      <div className={`min-h-screen ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
        <div className="bg-yellow-400 text-gray-900 text-xs font-bold py-2 overflow-hidden relative z-30">
            <div className="max-w-7xl mx-auto px-4 flex items-center">
                <span className="bg-gray-900 text-yellow-400 px-2 py-0.5 rounded text-[10px] uppercase tracking-wider mr-3 shrink-0 animate-pulse">Nổi bật</span>
                <div className="whitespace-nowrap overflow-hidden w-full">
                    <div className="inline-block animate-marquee">
                    {articles.slice(0, 3).map((a: Article) => (
                        <span key={a.id} className="mr-12 cursor-pointer hover:underline" onClick={() => {setActiveArticle(a); setView('article');}}>
                            <TrendingUp size={12} className="inline mr-1 mb-0.5"/> {a.title}
                        </span>
                    ))}
                    </div>
                </div>
            </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="md:hidden mb-6 overflow-x-auto pb-2 no-scrollbar">
                <div className="flex space-x-3">
                    {CATEGORIES.map(cat => (
                    <button key={cat} onClick={() => setSelectedCategory(cat)}
                        className={`whitespace-nowrap font-bold text-sm px-4 py-1.5 rounded-full transition-colors ${selectedCategory === cat ? 'bg-yellow-400 text-gray-900' : darkMode ? 'bg-gray-800 text-gray-300' : 'bg-gray-100 text-gray-600'}`}>
                        {cat}
                    </button>
                    ))}
                </div>
            </div>

            {loading ? <div className="flex justify-center py-20 text-gray-400">Đang tải...</div> : (
                <>
                    {filteredArticles.length > 0 ? (
                        <>
                            {featuredArticle && <ArticleCard article={featuredArticle} featured={true} setActiveArticle={setActiveArticle} setView={setView} darkMode={darkMode} />}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                                <div className="lg:col-span-8">
                                    <div className={`flex items-center justify-between mb-6 border-b pb-2 ${darkMode ? 'border-gray-800' : 'border-gray-200'}`}>
                                        <h2 className={`text-xl font-bold border-l-4 border-yellow-400 pl-3 ${darkMode ? 'text-white' : 'text-gray-900'}`}>Tin mới nhất</h2>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-10">
                                        {recentArticles.map((article: Article) => <ArticleCard key={article.id} article={article} setActiveArticle={setActiveArticle} setView={setView} darkMode={darkMode}/>)}
                                    </div>
                                </div>
                                
                                <div className="lg:col-span-4">
                                    <div className={`p-6 rounded-xl border sticky top-24 transition-colors ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-gray-50 border-gray-100'}`}>
                                        <h3 className={`font-bold mb-6 flex items-center uppercase tracking-wider text-sm ${darkMode ? 'text-yellow-400' : 'text-yellow-600'}`}>
                                            <Star size={16} className="mr-2 fill-current"/> Top quan tâm
                                        </h3>
                                        <ul className="space-y-6">
                                            {sideArticles.map((article: Article, idx: number) => (
                                                <li key={article.id} className="group cursor-pointer flex gap-4 items-start" onClick={() => {setActiveArticle(article); setView('article');}}>
                                                    <div className={`text-3xl font-black leading-none opacity-50 italic ${idx === 0 ? 'text-yellow-400' : idx === 1 ? 'text-gray-400' : idx === 2 ? 'text-orange-400' : darkMode ? 'text-gray-700' : 'text-gray-300'}`}>
                                                        0{idx + 1}
                                                    </div>
                                                    <div>
                                                        <h4 className={`text-sm font-bold leading-snug mb-1 transition-colors ${darkMode ? 'text-gray-200 group-hover:text-yellow-400' : 'text-gray-800 group-hover:text-yellow-600'}`}>
                                                            {article.title}
                                                        </h4>
                                                        <span className="text-xs text-gray-500 flex items-center"><Eye size={10} className="mr-1"/> {calculateDisplayViews(article)}</span>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                        
                                        <div className={`mt-10 pt-8 border-t ${darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
                                            <div className="relative overflow-hidden rounded-xl shadow-2xl group cursor-pointer">
                                                <div className="absolute inset-0 bg-gradient-to-br from-gray-900 via-gray-800 to-black"></div>
                                                <div className="absolute -top-10 -right-10 w-32 h-32 bg-yellow-400/20 rounded-full blur-2xl group-hover:bg-yellow-400/30 transition-all"></div>
                                                <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-yellow-400 to-transparent"></div>

                                                <div className="relative p-6 text-center">
                                                    <div className="inline-block bg-yellow-400/20 text-yellow-400 text-[10px] font-bold px-2 py-1 rounded mb-3 uppercase tracking-widest border border-yellow-400/30">Exclusive</div>
                                                    <h4 className="font-black text-white text-xl mb-2">NHẬN NGAY <span className="text-yellow-400">100 USDT</span></h4>
                                                    <p className="text-xs text-gray-400 mb-5 leading-relaxed">Đăng ký tài khoản giao dịch mới & hoàn thành KYC để nhận thưởng.</p>
                                                    
                                                    <a href={CUSTOM_LINKS.register} target="_blank" rel="noreferrer" className="block w-full bg-yellow-400 text-gray-900 text-xs font-bold py-3 rounded hover:bg-yellow-300 transition-all transform hover:-translate-y-0.5 shadow-[0_4px_14px_0_rgba(250,204,21,0.39)] uppercase tracking-wide">
                                                        Mở tài khoản ngay
                                                    </a>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </>
                    ) : <div className="text-center py-20 text-gray-400">Chưa có tin nào.</div>}
                </>
            )}
        </div>
      </div>
    );
};

const ArticleReader = ({ activeArticle, darkMode, articles, setActiveArticle }: any) => {
    const [scrollProgress, setScrollProgress] = useState(0);
    const [fontSize, setFontSize] = useState(18);

    useEffect(() => {
      const handleScroll = () => {
        const totalScroll = document.documentElement.scrollTop;
        const winHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
        setScrollProgress(Number(totalScroll / winHeight));
      };
      window.addEventListener('scroll', handleScroll);
      return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    if (!activeArticle) return null;
    const readingTime = calculateReadingTime(activeArticle.content);
    const displayViews = calculateDisplayViews(activeArticle);

    return (
      <div className={`min-h-screen pb-20 relative transition-colors duration-300 ${darkMode ? 'bg-gray-900 text-gray-200' : 'bg-white text-gray-900'}`}>
        <div className="fixed top-0 left-0 h-1.5 bg-yellow-400 z-[60]" style={{ width: `${scrollProgress * 100}%` }}></div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
                <div className="hidden lg:block lg:col-span-1">
                    <div className="sticky top-32 flex flex-col gap-4 items-center">
                         <button onClick={() => handleShare('facebook', activeArticle.title)} className="p-3 rounded-full bg-blue-600 text-white hover:scale-110 transition-transform shadow-md"><Facebook size={20}/></button>
                         <button onClick={() => handleShare('twitter', activeArticle.title)} className="p-3 rounded-full bg-sky-500 text-white hover:scale-110 transition-transform shadow-md"><Twitter size={20}/></button>
                         <button onClick={() => handleShare('copy', activeArticle.title)} className="p-3 rounded-full bg-gray-700 text-white hover:scale-110 transition-transform shadow-md"><Share2 size={20}/></button>
                    </div>
                </div>

                <div className="lg:col-span-7">
                    <div className="mb-8">
                        <div className="flex items-center gap-3 mb-4">
                             <span className="bg-yellow-100 text-yellow-800 font-bold text-xs px-2 py-1 rounded uppercase tracking-wider">{activeArticle.category}</span>
                             <span className="text-xs text-gray-400 font-medium flex items-center"><Clock size={12} className="mr-1"/> {readingTime} phút đọc</span>
                        </div>
                        <h1 className={`text-3xl md:text-4xl lg:text-5xl font-bold leading-tight mt-2 mb-6 ${darkMode ? 'text-white' : 'text-gray-900'}`}>{activeArticle.title}</h1>
                         <div className={`flex items-center justify-between text-sm border-b pb-6 ${darkMode ? 'border-gray-800 text-gray-400' : 'border-gray-100 text-gray-500'}`}>
                            <div className="flex items-center space-x-3">
                                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-white font-bold text-sm shadow-sm">{activeArticle.author.substring(0,2).toUpperCase()}</div>
                                <div>
                                    <span className={`font-bold block leading-none ${darkMode ? 'text-gray-200' : 'text-gray-900'}`}>{activeArticle.author}</span>
                                    <div className="flex items-center gap-2 text-xs opacity-80 mt-1">
                                        <span>{formatDate(activeArticle.createdAt)}</span>
                                        <span>•</span>
                                        <span className="flex items-center text-yellow-500"><Eye size={12} className="mr-1"/> {displayViews}</span>
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center space-x-4">
                                <div className={`flex items-center rounded-full px-2 py-1 space-x-2 ${darkMode ? 'bg-gray-800' : 'bg-gray-100'}`}>
                                    <button onClick={() => setFontSize(Math.max(14, fontSize - 2))} className="p-1 hover:text-yellow-500"><Minus size={14}/></button>
                                    <Type size={16} />
                                    <button onClick={() => setFontSize(Math.min(24, fontSize + 2))} className="p-1 hover:text-yellow-500"><Plus size={14}/></button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <p className={`text-xl font-medium leading-relaxed mb-10 italic border-l-4 pl-6 py-1 ${darkMode ? 'text-gray-300 border-yellow-600' : 'text-gray-700 border-yellow-400'}`}>{activeArticle.excerpt}</p>

                    <div style={{ fontSize: `${fontSize}px`, lineHeight: '1.8' }} className="transition-all duration-200">
                        {activeArticle.content.map((block: ContentBlock) => {
                            if (block.type === 'text') return <div key={block.id} className={`mb-6 whitespace-pre-line ${darkMode ? 'text-gray-300' : 'text-gray-800'}`}>{block.value}</div>;
                            if (block.type === 'image') return (
                                <figure key={block.id} className="my-10">
                                    <img src={block.value} alt={block.caption || ""} className="w-full rounded-xl shadow-lg" />
                                    {block.caption && <figcaption className={`text-center text-sm mt-3 py-2 px-4 rounded-md inline-block mx-auto ${darkMode ? 'bg-gray-800 text-gray-400' : 'bg-gray-50 text-gray-500'}`}>{block.caption}</figcaption>}
                                </figure>
                            );
                            if (block.type === 'quote') return <blockquote key={block.id} className={`border-l-4 pl-6 py-4 my-12 text-2xl font-bold rounded-r-lg ${darkMode ? 'border-yellow-500 bg-gray-800 text-white' : 'border-yellow-400 bg-gray-50 text-gray-900'}`}>"{block.value}"</blockquote>;
                            return null;
                        })}
                    </div>
                    
                    <div className={`mt-12 pt-8 border-t ${darkMode ? 'border-gray-800' : 'border-gray-200'}`}>
                        <div className="flex items-center justify-between mb-8">
                             <span className="font-bold">Chia sẻ bài viết</span>
                             <div className="flex gap-2">
                                 <button onClick={() => handleShare('facebook', activeArticle.title)} className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center text-white hover:opacity-90"><Facebook size={18}/></button>
                                 <button onClick={() => handleShare('twitter', activeArticle.title)} className="w-10 h-10 rounded-full bg-sky-500 flex items-center justify-center text-white hover:opacity-90"><Twitter size={18}/></button>
                                 <button onClick={() => handleShare('copy', activeArticle.title)} className={`w-10 h-10 rounded-full flex items-center justify-center text-white hover:opacity-90 ${darkMode ? 'bg-gray-700' : 'bg-gray-400'}`}><Share2 size={18}/></button>
                             </div>
                        </div>
                    </div>
                </div>

                <div className="hidden lg:block lg:col-span-4">
                    <div className="sticky top-32 space-y-8">
                        <div className={`p-5 rounded-xl border shadow-sm ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`}>
                            <h3 className={`font-bold mb-4 flex items-center text-lg ${darkMode ? 'text-white' : 'text-gray-900'}`}>
                                <List size={20} className="mr-2 text-yellow-500" /> Mục lục
                            </h3>
                            <ul className={`space-y-3 text-sm font-medium ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                                <li className="cursor-pointer hover:text-yellow-500 pl-3 border-l-2 border-transparent hover:border-yellow-500 py-1">1. Tóm tắt sự kiện chính</li>
                                <li className="cursor-pointer hover:text-yellow-500 pl-3 border-l-2 border-transparent hover:border-yellow-500 py-1">2. Dữ liệu On-chain đáng chú ý</li>
                                <li className="cursor-pointer hover:text-yellow-500 pl-3 border-l-2 border-transparent hover:border-yellow-500 py-1">3. Phân tích kỹ thuật</li>
                            </ul>
                        </div>
                        <div className={`p-5 rounded-xl border ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-gray-50 border-gray-100'}`}>
                            <h3 className={`font-bold mb-4 ${darkMode ? 'text-white' : 'text-gray-900'}`}>Tin cùng chuyên mục</h3>
                            <div className="space-y-4">
                                {articles.filter((a: Article) => a.category === activeArticle.category && a.id !== activeArticle.id).slice(0, 4).map((a: Article) => (
                                    <div key={a.id} className="flex gap-3 cursor-pointer group" onClick={() => { window.scrollTo(0,0); setActiveArticle(a); }}>
                                        <div className="w-20 h-16 flex-shrink-0 bg-gray-200 rounded overflow-hidden relative">
                                            <img src={a.coverImage || DEFAULT_COVER} className="w-full h-full object-cover" alt=""/>
                                        </div>
                                        <h4 className={`text-sm font-bold line-clamp-2 leading-snug ${darkMode ? 'text-gray-300 group-hover:text-yellow-400' : 'text-gray-800 group-hover:text-yellow-600'}`}>{a.title}</h4>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
      </div>
    );
};

const Editor = ({ 
    editorTitle, setEditorTitle, 
    editorExcerpt, setEditorExcerpt, 
    editorCategory, setEditorCategory, 
    editorCover, setEditorCover, 
    editorBlocks, setEditorBlocks, 
    saveArticle, isSaving, setView, activeArticle, darkMode 
}: any) => {

    const addBlock = useCallback((type: 'text' | 'image' | 'quote') => {
        setEditorBlocks((prev: any) => [...prev, { id: generateId(), type, value: '', caption: null }]);
    }, [setEditorBlocks]);

    const updateBlock = useCallback((id: string, value: string, caption?: string) => {
        setEditorBlocks((blocks: any) => blocks.map((b: any) => b.id === id ? { ...b, value, caption: caption || null } : b));
    }, [setEditorBlocks]);

    const removeBlock = useCallback((id: string) => {
        setEditorBlocks((blocks: any) => blocks.filter((b: any) => b.id !== id));
    }, [setEditorBlocks]);

    const moveBlock = useCallback((index: number, direction: 'up' | 'down') => {
        setEditorBlocks((blocks: any) => {
             if ((direction === 'up' && index === 0) || (direction === 'down' && index === blocks.length - 1)) return blocks;
             const newBlocks = [...blocks];
             const tIndex = direction === 'up' ? index - 1 : index + 1;
             [newBlocks[index], newBlocks[tIndex]] = [newBlocks[tIndex], newBlocks[index]];
             return newBlocks;
        });
    }, [setEditorBlocks]);

    const wordCount = useMemo(() => {
        const text = editorBlocks.reduce((acc: string, b: ContentBlock) => acc + (b.value || '') + ' ', '');
        return text.trim().length === 0 ? 0 : text.trim().split(/\s+/).length;
    }, [editorBlocks]);

    const containerClass = darkMode ? 'bg-gray-900' : 'bg-white';
    const headerClass = darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white/95 border-gray-100';
    const textClass = darkMode ? 'text-white' : 'text-gray-900';
    const subTextClass = darkMode ? 'text-gray-400' : 'text-gray-500';
    const inputBgClass = darkMode ? 'bg-transparent' : 'bg-transparent';
    const placeholderClass = darkMode ? 'placeholder-gray-600' : 'placeholder-gray-300';
    const sidebarClass = darkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200';
    const inputBorderClass = darkMode ? 'bg-gray-700 border-gray-600 text-white' : 'bg-gray-50 border-gray-200 text-gray-900';
    const blockHoverClass = darkMode ? 'hover:bg-gray-800/50' : 'hover:bg-gray-50/50';
    const blockTextClass = darkMode ? 'text-gray-200' : 'text-gray-800';

    return (
    <div className={`min-h-screen ${containerClass}`}>
      <div className={`max-w-5xl mx-auto px-4 py-8`}>
        <div className={`flex items-center justify-between mb-8 sticky top-0 backdrop-blur z-40 py-4 border-b transition-colors ${headerClass}`}>
            <div className="flex items-center">
            <button onClick={() => setView('admin')} className={`mr-4 p-2 rounded-full transition-colors ${darkMode ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}><ChevronLeft size={24} /></button>
            <div>
                    <h2 className={`text-xl font-bold ${textClass}`}>{activeArticle ? 'Sửa bài' : 'Bài mới'}</h2>
                    <p className={`text-xs font-medium mt-0.5 ${subTextClass}`}>{wordCount} từ</p>
            </div>
            </div>
            <div className="flex space-x-3">
            <button onClick={() => setView('admin')} className={`px-4 py-2 rounded-lg font-medium transition-colors ${darkMode ? 'text-gray-400 hover:bg-gray-800' : 'text-gray-600 hover:bg-gray-100'}`}>Hủy</button>
            <button onClick={saveArticle} disabled={isSaving} className="bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded-lg flex items-center shadow-lg font-bold disabled:opacity-50">
                <Save size={18} className="mr-2" /> {isSaving ? 'Đang lưu...' : 'Đăng bài'}
            </button>
            </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 space-y-6">
                <input 
                    type="text" 
                    value={editorTitle} 
                    onChange={(e) => setEditorTitle(e.target.value)} 
                    placeholder="Tiêu đề bài viết..." 
                    className={`w-full text-4xl font-bold border-none outline-none leading-tight ${inputBgClass} ${textClass} ${placeholderClass}`}
                />
                <textarea 
                    value={editorExcerpt} 
                    onChange={(e) => setEditorExcerpt(e.target.value)} 
                    placeholder="Sapo (Tóm tắt)..." 
                    className={`w-full text-xl font-medium border-none outline-none resize-none h-auto min-h-[80px] italic ${inputBgClass} ${darkMode ? 'text-gray-300' : 'text-gray-600'} ${placeholderClass}`}
                />

                <div className={`space-y-8 pt-8 border-t border-dashed pb-20 ${darkMode ? 'border-gray-700' : 'border-gray-200'}`}>
                    {editorBlocks.map((block: ContentBlock, index: number) => (
                        <div key={block.id} className={`group relative pl-0 md:pl-12 transition-all rounded-xl p-2 ${blockHoverClass}`}>
                            <div className="absolute left-0 top-2 flex flex-col space-y-2 opacity-0 group-hover:opacity-100 transition-all transform -translate-x-4 group-hover:translate-x-0">
                                <button onClick={() => moveBlock(index, 'up')} className={`p-1.5 border shadow-sm rounded ${darkMode ? 'bg-gray-800 border-gray-600 text-gray-400 hover:bg-gray-700' : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'}`}><ChevronLeft className="rotate-90" size={14}/></button>
                                <button onClick={() => removeBlock(block.id)} className={`p-1.5 border shadow-sm rounded text-red-500 ${darkMode ? 'bg-gray-800 border-gray-600 hover:bg-red-900/30' : 'bg-white border-gray-200 hover:bg-red-50'}`}><Trash2 size={14}/></button>
                                <button onClick={() => moveBlock(index, 'down')} className={`p-1.5 border shadow-sm rounded ${darkMode ? 'bg-gray-800 border-gray-600 text-gray-400 hover:bg-gray-700' : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'}`}><ChevronLeft className="-rotate-90" size={14}/></button>
                            </div>

                            {block.type === 'text' && (
                                <textarea 
                                    value={block.value} 
                                    onChange={(e) => updateBlock(block.id, e.target.value)} 
                                    placeholder="Nội dung..." 
                                    className={`w-full text-lg leading-relaxed border-none outline-none bg-transparent resize-none overflow-hidden ${blockTextClass} ${placeholderClass}`} 
                                    rows={Math.max(2, block.value.split('\n').length)}
                                />
                            )}
                            {block.type === 'image' && (
                                <div className={`p-4 rounded-xl border shadow-sm ${darkMode ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`}>
                                    <input 
                                        type="text" 
                                        value={block.value} 
                                        onChange={(e) => updateBlock(block.id, e.target.value, block.caption || undefined)} 
                                        className={`w-full text-sm p-2 rounded mb-2 outline-none focus:border-yellow-400 border ${darkMode ? 'bg-gray-900 border-gray-600 text-white' : 'bg-gray-50 border-gray-200 text-gray-900'}`} 
                                        placeholder="Link ảnh (URL)..."
                                    />
                                    {block.value ? <img src={block.value} className="w-full h-auto max-h-96 object-contain rounded" alt="" /> : <div className={`h-20 flex items-center justify-center ${darkMode ? 'bg-gray-900 text-gray-500' : 'bg-gray-50 text-gray-400'}`}>Chưa có ảnh</div>}
                                    <input 
                                        type="text" 
                                        value={block.caption || ''} 
                                        onChange={(e) => updateBlock(block.id, block.value, e.target.value)} 
                                        className={`w-full mt-2 text-center text-sm italic bg-transparent outline-none ${darkMode ? 'text-gray-400' : 'text-gray-500'} ${placeholderClass}`} 
                                        placeholder="Chú thích ảnh..."
                                    />
                                </div>
                            )}
                            {block.type === 'quote' && (
                                <div className="flex">
                                    <div className="w-1 bg-yellow-400 rounded-full mr-4 flex-shrink-0"></div>
                                    <textarea 
                                        value={block.value} 
                                        onChange={(e) => updateBlock(block.id, e.target.value)} 
                                        placeholder="Trích dẫn..." 
                                        className={`w-full text-2xl font-bold italic border-none outline-none bg-transparent resize-none py-2 ${textClass} ${placeholderClass}`} 
                                        rows={2}
                                    />
                                </div>
                            )}
                        </div>
                    ))}
                </div>

                <div className={`fixed bottom-8 left-1/2 transform -translate-x-1/2 flex justify-center items-center space-x-1 p-1.5 backdrop-blur rounded-full shadow-2xl border z-50 ${darkMode ? 'bg-gray-800/90 border-gray-600 text-white' : 'bg-gray-900/90 border-gray-700 text-white'}`}>
                    <button onClick={() => addBlock('text')} className="px-5 py-2 hover:bg-white/10 rounded-full"><Type size={20} /></button>
                    <button onClick={() => addBlock('image')} className="px-5 py-2 hover:bg-white/10 rounded-full"><ImageIcon size={20} /></button>
                    <button onClick={() => addBlock('quote')} className="px-5 py-2 hover:bg-white/10 rounded-full"><PenTool size={20} /></button>
                </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
                <div className={`p-5 rounded-xl border shadow-sm sticky top-24 ${sidebarClass}`}>
                    <h3 className={`font-bold mb-4 pb-2 border-b ${darkMode ? 'border-gray-700 text-white' : 'border-gray-100 text-gray-900'}`}>Cấu hình</h3>
                    <div className="mb-5">
                        <label className={`block text-xs font-bold uppercase mb-1.5 ${subTextClass}`}>Danh mục</label>
                        <select 
                            value={editorCategory} 
                            onChange={(e) => setEditorCategory(e.target.value)} 
                            className={`w-full rounded-lg p-2.5 outline-none border focus:border-yellow-400 ${inputBorderClass}`}
                        >
                            {CATEGORIES.slice(1).map(c => <option key={c} value={c} className={darkMode ? 'bg-gray-800' : ''}>{c}</option>)}
                        </select>
                    </div>
                    <div className="mb-5">
                        <label className={`block text-xs font-bold uppercase mb-1.5 ${subTextClass}`}>Ảnh bìa (URL)</label>
                        <input 
                            type="text" 
                            value={editorCover} 
                            onChange={(e) => setEditorCover(e.target.value)} 
                            placeholder="https://..." 
                            className={`w-full rounded-lg p-2.5 outline-none text-sm border focus:border-yellow-400 ${inputBorderClass}`}
                        />
                    </div>
                    {editorCover && <img src={editorCover} className="w-full rounded-lg border border-gray-700" alt="" />}
                </div>
            </div>
        </div>
      </div>
    </div>
    );
};

const AdminDashboard = ({ articles, startNewArticle, editArticle, deleteArticle }: any) => (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-2xl font-bold text-gray-900">CMS Quản trị</h1>
        <div className="flex space-x-4">
             <div className="bg-white px-4 py-2 rounded-lg border border-gray-200 text-sm font-medium text-gray-600 shadow-sm">
                Tổng bài viết: <strong className="text-gray-900">{articles.length}</strong>
             </div>
            <button onClick={startNewArticle} className="bg-yellow-400 hover:bg-yellow-500 text-gray-900 font-bold px-4 py-2 rounded-lg flex items-center shadow-sm transition-colors">
            <PenTool size={18} className="mr-2" /> Viết bài mới
            </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Bài viết</th>
              <th className="px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Danh mục</th>
              <th className="px-6 py-4 text-center text-xs font-bold text-gray-500 uppercase tracking-wider">Views (Ảo)</th>
              <th className="px-6 py-4 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">Thao tác</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {articles.map((article: Article) => (
              <tr key={article.id} className="hover:bg-gray-50 transition-colors group">
                <td className="px-6 py-4">
                  <div className="flex items-center">
                    <img className="h-12 w-16 rounded object-cover mr-4 bg-gray-100 border border-gray-200" src={article.coverImage} alt="" />
                    <div>
                        <div className="text-sm font-bold text-gray-900 line-clamp-1">{article.title}</div>
                        <div className="text-xs text-gray-400 mt-1">{formatDate(article.createdAt)}</div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full bg-gray-100 text-gray-600 border border-gray-200">{article.category}</span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-center text-sm text-gray-500 font-bold">
                  {calculateDisplayViews(article)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  <button onClick={() => editArticle(article)} className="text-blue-600 hover:text-blue-800 mr-4 font-bold hover:bg-blue-50 p-2 rounded">Sửa</button>
                  <button onClick={() => deleteArticle(article.id)} className="text-red-600 hover:text-red-800 font-bold hover:bg-red-50 p-2 rounded">Xóa</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
);

// --- 5. MAIN APP COMPONENT ---

export default function App() {
  // App State
  const [user, setUser] = useState<any>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [view, setView] = useState<'home' | 'article' | 'admin' | 'editor'>('home');
  const [selectedCategory, setSelectedCategory] = useState('Tất cả');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  
  // Data State
  const [articles, setArticles] = useState<Article[]>([]);
  const [activeArticle, setActiveArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Editor State
  const [editorTitle, setEditorTitle] = useState('');
  const [editorExcerpt, setEditorExcerpt] = useState('');
  const [editorCategory, setEditorCategory] = useState(CATEGORIES[1]);
  const [editorCover, setEditorCover] = useState('');
  const [editorBlocks, setEditorBlocks] = useState<ContentBlock[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // Admin Login State
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminLogin, setShowAdminLogin] = useState(false);

  // --- Firebase Init ---
  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;
    // Sử dụng collection đã xử lý appId an toàn
    const q = collection(db, 'artifacts', appId, 'public', 'data', 'articles');
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedArticles = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Article[];
      fetchedArticles.sort((a, b) => {
        const dateA = a.createdAt?.seconds || 0;
        const dateB = b.createdAt?.seconds || 0;
        return dateB - dateA;
      });
      setArticles(fetchedArticles);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching articles:", error);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  // --- Secret Key Listener ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === 'q' || e.key === 'Q')) {
        e.preventDefault();
        setShowAdminLogin(prev => !prev);
      }
    };
    const handleScroll = () => setShowScrollTop(window.scrollY > 300);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll);
    return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // --- Actions ---
  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPassword === 'thanhphat2003') {
      setIsAdmin(true);
      setShowAdminLogin(false);
      setView('admin');
      setAdminPassword('');
    } else {
      alert('Mật khẩu không đúng.');
    }
  };

  const startNewArticle = () => {
    setEditorTitle('');
    setEditorExcerpt('');
    setEditorCategory(CATEGORIES[1]);
    setEditorCover('');
    setEditorBlocks([{ id: generateId(), type: 'text', value: '', caption: null }]);
    setActiveArticle(null);
    setView('editor');
  };

  const editArticle = (article: Article) => {
    setEditorTitle(article.title);
    setEditorExcerpt(article.excerpt);
    setEditorCategory(article.category);
    setEditorCover(article.coverImage);
    setEditorBlocks(article.content || []);
    setActiveArticle(article);
    setView('editor');
  };

  const deleteArticle = async (id: string) => {
    if (confirm('Xóa bài viết này?')) {
      try { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'articles', id)); } catch (e) { console.error(e); }
    }
  };

  const saveArticle = async () => {
    if (!editorTitle.trim()) return alert('Thiếu tiêu đề');
    if (!user) return;
    setIsSaving(true);
    const sanitizedBlocks = editorBlocks.map(block => ({ id: block.id, type: block.type, value: block.value || '', caption: block.caption || null }));
    let viewConfig = activeArticle?.viewConfig;
    if (!activeArticle && !viewConfig) {
        viewConfig = { base: randomInt(2000, 8000), daily: randomInt(200, 500), cap: randomInt(141000, 789000) };
    }
    const articleData = {
      title: editorTitle,
      excerpt: editorExcerpt,
      category: editorCategory,
      coverImage: editorCover || DEFAULT_COVER,
      content: sanitizedBlocks,
      author: 'Admin',
      updatedAt: serverTimestamp(),
      ...(activeArticle ? {} : { createdAt: serverTimestamp(), viewConfig })
    };
    try {
      if (activeArticle) await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'articles', activeArticle.id), articleData);
      else await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'articles'), articleData);
      setView('admin');
    } catch (e) { alert("Lỗi lưu: " + e); }
    setIsSaving(false);
  };

  const LoginModal = () => (
    <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center px-4 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-sm w-full">
        <div className="flex justify-between items-center mb-6"><h3 className="text-xl font-bold text-gray-900">Đăng nhập Admin</h3><button onClick={() => setShowAdminLogin(false)} className="text-gray-400"><X size={24}/></button></div>
        <form onSubmit={handleAdminLogin}>
          <div className="mb-5"><input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} className="w-full border border-gray-300 rounded-lg p-3 focus:border-yellow-400 outline-none" placeholder="********" autoFocus/></div>
          <button type="submit" className="w-full bg-yellow-400 text-gray-900 py-3 rounded-lg font-bold hover:bg-yellow-500">Truy cập hệ thống</button>
        </form>
      </div>
    </div>
  );

  return (
    <div className={`min-h-screen font-sans selection:bg-yellow-100 selection:text-yellow-900 relative ${darkMode ? 'bg-gray-900 text-white' : 'bg-white text-gray-900'}`}>
      <Navbar setView={setView} setSelectedCategory={setSelectedCategory} selectedCategory={selectedCategory} darkMode={darkMode} setDarkMode={setDarkMode} isAdmin={isAdmin} setShowAdminLogin={setShowAdminLogin} />
      
      <main className="pb-12">
        {view === 'home' && <HomeView articles={articles} loading={loading} selectedCategory={selectedCategory} setSelectedCategory={setSelectedCategory} setActiveArticle={setActiveArticle} setView={setView} darkMode={darkMode}/>}
        {view === 'article' && <ArticleReader activeArticle={activeArticle} darkMode={darkMode} articles={articles} setActiveArticle={setActiveArticle} />}
        {view === 'admin' && isAdmin && <AdminDashboard articles={articles} startNewArticle={startNewArticle} editArticle={editArticle} deleteArticle={deleteArticle} />}
        {view === 'editor' && isAdmin && 
            <Editor 
                editorTitle={editorTitle} setEditorTitle={setEditorTitle}
                editorExcerpt={editorExcerpt} setEditorExcerpt={setEditorExcerpt}
                editorCategory={editorCategory} setEditorCategory={setEditorCategory}
                editorCover={editorCover} setEditorCover={setEditorCover}
                editorBlocks={editorBlocks} setEditorBlocks={setEditorBlocks}
                saveArticle={saveArticle} isSaving={isSaving} setView={setView} activeArticle={activeArticle}
                darkMode={darkMode} 
            />
        }
      </main>

      {showAdminLogin && <LoginModal />}
      {showScrollTop && <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="fixed bottom-8 right-8 bg-yellow-400 p-3 rounded-full shadow-lg z-40 hover:bg-yellow-500 text-gray-900"><ArrowUp size={24}/></button>}
      
      {view === 'home' && (
        <footer className={`py-16 border-t transition-colors ${darkMode ? 'bg-gray-900 border-gray-800 text-white' : 'bg-white border-gray-200 text-gray-900'}`}>
          <div className="max-w-7xl mx-auto px-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-12">
                {/* FOOTER COLUMN 1: LOGO & DESC */}
                <div className="md:col-span-5">
                    <Logo darkMode={darkMode} className="mb-6" />
                    <p className={`text-sm leading-relaxed mb-6 max-w-md ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                        Trang thông tin hàng đầu về thị trường tài chính, cung cấp cái nhìn sắc bén và đa chiều cho cộng đồng nhà đầu tư Việt Nam.
                    </p>
                    <div className="flex space-x-3">
                        <a href={CUSTOM_LINKS.facebook} target="_blank" className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${darkMode ? 'bg-gray-800 hover:bg-blue-600 text-white' : 'bg-gray-100 hover:bg-blue-600 text-gray-600 hover:text-white'}`}><Facebook size={18}/></a>
                        <a href={CUSTOM_LINKS.twitter} target="_blank" className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${darkMode ? 'bg-gray-800 hover:bg-sky-500 text-white' : 'bg-gray-100 hover:bg-sky-500 text-gray-600 hover:text-white'}`}><Twitter size={18}/></a>
                        <a href={CUSTOM_LINKS.telegram} target="_blank" className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${darkMode ? 'bg-gray-800 hover:bg-blue-500 text-white' : 'bg-gray-100 hover:bg-blue-500 text-gray-600 hover:text-white'}`}><Send size={18}/></a>
                    </div>
                </div>

                {/* FOOTER COLUMN 2: LINKS */}
                <div className="md:col-span-3">
                    <h4 className={`font-bold mb-6 uppercase text-sm tracking-widest border-b pb-2 inline-block ${darkMode ? 'text-white border-gray-700' : 'text-gray-900 border-gray-300'}`}>Khám phá</h4>
                    <ul className={`space-y-3 text-sm ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                        {CATEGORIES.slice(1,5).map(cat => (
                            <li key={cat}>
                                <button onClick={() => {setSelectedCategory(cat); window.scrollTo(0,0);}} className="hover:text-yellow-500 transition-colors flex items-center">
                                    <ChevronRight size={14} className="mr-1 opacity-0 group-hover:opacity-100 transition-opacity"/> {cat}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>

                {/* FOOTER COLUMN 3: NEWSLETTER */}
                <div className="md:col-span-4">
                    <h4 className={`font-bold mb-6 uppercase text-sm tracking-widest border-b pb-2 inline-block ${darkMode ? 'text-white border-gray-700' : 'text-gray-900 border-gray-300'}`}>Đăng ký nhận tin</h4>
                    <p className={`text-sm mb-4 ${darkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                        Nhận phân tích thị trường mới nhất và cơ hội đầu tư sớm nhất.
                    </p>
                    <div className="flex flex-col space-y-3">
                        <a href={CUSTOM_LINKS.register} target="_blank" className="block w-full bg-yellow-400 text-center text-gray-900 font-bold py-3 rounded hover:bg-yellow-300 transition-all transform hover:-translate-y-0.5 shadow-lg uppercase text-xs tracking-wider">
                            Đăng ký ngay
                        </a>
                        <p className="text-[10px] text-gray-500 text-center mt-2">Không spam. Hủy đăng ký bất cứ lúc nào.</p>
                    </div>
                </div>
            </div>
            
            <div className={`mt-16 pt-8 border-t flex flex-col md:flex-row justify-between items-center text-xs ${darkMode ? 'border-gray-800 text-gray-500' : 'border-gray-200 text-gray-500'}`}>
                <p>© 2024 KHÔNG TRÚNG THÌ TRẬT. All rights reserved.</p>
                <div className="flex space-x-6 mt-4 md:mt-0">
                    <a href="#" className="hover:text-yellow-500 transition-colors">Điều khoản</a>
                    <a href="#" className="hover:text-yellow-500 transition-colors">Bảo mật</a>
                    <a href="#" className="hover:text-yellow-500 transition-colors">Liên hệ</a>
                </div>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}