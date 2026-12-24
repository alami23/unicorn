'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { usePathname, useSearchParams, useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { useTheme } from 'next-themes'
import { 
  LayoutDashboard, 
  Trees, 
  Armchair, 
  FileText, 
  Calculator, 
  Undo2, 
  Users, 
  UserCircle, 
  Receipt, 
  Tags, 
  UserCog, 
  History, 
  ArrowLeftRight, 
  MessageSquare, 
  BarChart3,
  LayoutGrid,
  Menu,
  X,
  ChevronRight,
  Database,
  Search,
  User,
  Box,
  ShoppingBag,
  Sun,
  Moon,
  Home,
  Zap,
  Plus,
  ShoppingCart,
  ShieldAlert
} from 'lucide-react'
import { cn, isSafeAvatarSrc } from '@/lib/utils'

const OnboardingModal = dynamic(() => import('@/components/OnboardingModal'), { ssr: false })

const menuItems = [
  { name: 'Dashboard', icon: LayoutDashboard, href: '/', permission: 'Dashboard' }, 
  { name: 'Solo Wood', icon: Trees, href: '/solo-wood', permission: 'solo wood' },
  { name: 'POS Wood', icon: Trees, href: '/pos-wood', permission: 'pos wood' },
  { name: 'POS Furniture', icon: Armchair, href: '/pos-furniture', permission: 'pos furniture' },
  { 
    name: 'Invoice', 
    icon: FileText, 
    href: '/invoice',
    subItems: [
      { name: 'Furniture Invoice', icon: Armchair, href: '/invoice?type=Furniture', permission: 'Furniture Invoices' },
      { name: 'Wood Invoice', icon: Trees, href: '/invoice?type=Wood', permission: 'Wood Invoices' },
    ]
  },
  { 
    name: 'Customer', 
    icon: Users, 
    href: '/customer',
    permission: 'Customer',
    subItems: [
      { name: 'Customer List', icon: Users, href: '/customer' },
      { name: 'Customer Statement', icon: UserCircle, href: '/customer-statement', permission: 'Customer Statement' },
    ]
  },
  { name: 'Bills', icon: Receipt, href: '/bills', permission: 'Bills & Expenses' },
  { 
    name: 'Inventory', 
    icon: Box, 
    href: '/furniture-inventory',
    subItems: [
      { name: 'Furniture', icon: ShoppingBag, href: '/furniture-inventory', permission: 'Furniture Inventory' },
      { name: 'Wood', icon: Box, href: '/wood-inventory', permission: 'Wood Inventory' },
    ]
  },
  { 
    name: 'Category', 
    icon: Tags, 
    href: '/furniture-category',
    subItems: [
      { name: 'Furniture', icon: Tags, href: '/furniture-category', permission: 'Furniture Category' },
      { name: 'Wood', icon: Trees, href: '/wood-category', permission: 'Wood Category' },
    ]
  },
  { 
    name: 'Staff', 
    icon: UserCog, 
    href: '/staff',
    permission: 'Staff',
    subItems: [
      { name: 'Staff List', icon: UserCog, href: '/staff' },
      { name: 'Staff Statement', icon: History, href: '/staff-statement', permission: 'Staff Statement' },
    ]
  },
  { name: 'Transactions', icon: ArrowLeftRight, href: '/transactions', permission: 'Transaction' },
  { name: 'SMS', icon: MessageSquare, href: '/sms', permission: 'SMS' },
  { name: 'Reports', icon: BarChart3, href: '/reports', permission: 'Reports' },
  { name: 'Settings', icon: UserCog, href: '/settings', permission: 'Settings' },
]

import { supabase } from '@/lib/supabase'
import { LogOut } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import PrefetchManager from '@/components/PrefetchManager'
import { prefetchRouteData, resetRoutePrefetchHistory } from '@/lib/routePrefetcher'
import { clearTenantDataCache } from '@/lib/supabaseCache'

const ROUTE_TITLE_MAP: Record<string, string> = {
  '/': 'Dashboard',
  '/solo-wood': 'Solo Wood',
  '/pos-wood': 'POS Wood',
  '/pos-furniture': 'POS Furniture',
  '/invoice': 'Invoices',
  '/customer': 'Customer',
  '/customer/add': 'Add New Customer',
  '/customer-statement': 'Customer Statement',
  '/bills': 'Bills & Vendors',
  '/furniture-inventory': 'Furniture Inventory',
  '/wood-inventory': 'Wood Inventory',
  '/wood-inventory/make-excel': 'Make Excel File',
  '/furniture-category': 'Furniture Categories',
  '/wood-category': 'Wood Category',
  '/staff': 'Staff',
  '/staff-statement': 'Staff Statement',
  '/transactions': 'Financial Transactions',
  '/sms': 'SMS',
  '/reports': 'Business Reports',
  '/profile': 'My Profile',
  '/settings': 'Settings',
}

function getDynamicPageTitle(
  pathname: string | null,
  searchParams: ReturnType<typeof useSearchParams>,
  explicitTitle?: string
): string {
  if (explicitTitle && explicitTitle.trim()) return explicitTitle.trim()
  const path = (pathname || '/').replace(/\/+$/, '') || '/'

  if (path === '/invoice') {
    const typeParam = (searchParams?.get('type') || '').trim().toLowerCase()
    if (typeParam === 'furniture') return 'Furniture Invoices'
    if (typeParam === 'wood') return 'Wood Invoices'
    return 'Invoices'
  }

  if (ROUTE_TITLE_MAP[path]) return ROUTE_TITLE_MAP[path]

  const segment = path.split('/').filter(Boolean).pop() || 'Dashboard'
  return segment
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

export default function DashboardLayout({
  children,
  title,
  badge,
}: {
  children: React.ReactNode
  title?: string
  badge?: React.ReactNode
}) {
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true)
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
  const [isAllOptionsOpen, setIsAllOptionsOpen] = useState(false) // Added
  const [isPosSellOpen, setIsPosSellOpen] = useState(false) // Added pos sell popup state
  const [isInvoiceOpen, setIsInvoiceOpen] = useState(false) // Added invoice popup state
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({})
  const [isHeaderHidden, setIsHeaderHidden] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const lastScrollYRef = useRef(0)
  const { theme, setTheme } = useTheme()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, logout, businessName, businessLogo, businessLogoX, businessLogoY, businessLogoZoom, userRole } = useAuth()
  const [dbStatus, setDbStatus] = useState<'checking' | 'connected' | 'error'>('checking')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false)
  const pageTitle = getDynamicPageTitle(pathname, searchParams, title)
  const headerAvatarUrl = !avatarLoadFailed && isSafeAvatarSrc(user?.avatar_url) ? user.avatar_url : null

  useEffect(() => {
    setAvatarLoadFailed(false)
  }, [user?.avatar_url])

  const checkDb = async (forceClearCache = false) => {
    setIsRefreshing(true)
    try {
      if (forceClearCache) {
        clearTenantDataCache()
        resetRoutePrefetchHistory()
      }
      const { error } = await supabase.from('app_settings').select('id').limit(1)
      if (error) throw error
      setDbStatus('connected')
    } catch (err: any) {
      console.error('DB check failed:', err?.message ? `${err.message}${err.details ? ` - ${err.details}` : ''}${err.code ? ` (code: ${err.code})` : ''}` : err, err)
      setDbStatus('error')
    } finally {
      setTimeout(() => setIsRefreshing(false), 600)
    }
  }

  useEffect(() => {
    let activeFetches = 0
    let stopTimer: NodeJS.Timeout | null = null

    const handleFetchStart = () => {
      activeFetches++
      setIsRefreshing(true)
    }

    const handleFetchEnd = () => {
      activeFetches = Math.max(0, activeFetches - 1)
      if (activeFetches === 0) {
        if (stopTimer) clearTimeout(stopTimer)
        stopTimer = setTimeout(() => {
          setIsRefreshing(false)
        }, 500)
      }
    }

    window.addEventListener('db-fetch-start', handleFetchStart)
    window.addEventListener('db-fetch-end', handleFetchEnd)

    return () => {
      window.removeEventListener('db-fetch-start', handleFetchStart)
      window.removeEventListener('db-fetch-end', handleFetchEnd)
      if (stopTimer) clearTimeout(stopTimer)
    }
  }, [])
  
  const [unauthorizedAlert, setUnauthorizedAlert] = useState<{isOpen: boolean, requiredPermission?: string}>({isOpen: false})

  useEffect(() => {
    if (unauthorizedAlert.isOpen) {
      const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3')
      audio.play().catch(e => console.log('Audio play failed:', e))
    }
  }, [unauthorizedAlert.isOpen]);

  const hasPermission = useCallback((permission?: string) => {
    if (!permission) return true;
    if (permission === 'Settings') return true;
    if (!userRole) return false;
    if (userRole.permissions?.includes('All Access')) return true;
    if (permission === 'Invoices') {
      return userRole.permissions?.includes('Furniture Invoices') || userRole.permissions?.includes('Wood Invoices');
    }
    return userRole.permissions?.includes(permission);
  }, [userRole]);

  const handlePrefetchIntent = useCallback((href: string, permission?: string) => {
    if (!hasPermission(permission)) return;
    try {
      router.prefetch(href);
    } catch {
      // Non-blocking
    }
    prefetchRouteData(href);
  }, [hasPermission, router]);

  const toggleExpand = (name: string) => {
    setExpandedItems(prev => {
      const isCurrentlyExpanded = !!prev[name];
      if (!isCurrentlyExpanded) {
        return { [name]: true };
      }
      return { ...prev, [name]: false };
    })
  }
  
  useEffect(() => {
    checkDb()
    const interval = setInterval(checkDb, 30000) // Check every 30s

    return () => {
      clearInterval(interval)
    }
  }, [])

  const currentTheme = theme === 'dark' ? 'dark' : 'light'

  const isItemActive = (href: string) => {
    const [path, query] = href.split('?')
    if (pathname !== path) return false
    if (!query) {
      if (path === '/invoice') {
        const typeParam = (searchParams?.get('type') || '').trim().toLowerCase()
        return !typeParam || typeParam === 'all' || typeParam.includes(',')
      }
      return !searchParams?.toString()
    }
    
    const params = new URLSearchParams(query)
    for (const [key, value] of params.entries()) {
      if ((searchParams?.get(key) || '').toLowerCase() !== value.toLowerCase()) return false
    }
    return true
  }

  const handleLogout = async () => {
    try {
      logout()
    } catch (error) {
      console.error('Logout error:', error)
    }
  }

  useEffect(() => {
    setMounted(true)

    const desktopMedia = window.matchMedia('(min-width: 1024px)')
    const handleBreakpointChange = (e: MediaQueryListEvent) => {
      // Automatically close the mobile/tablet drawer when crossing into desktop view
      if (e.matches) {
        setIsMobileDrawerOpen(false)
      }
    }

    if (desktopMedia.matches) {
      setIsMobileDrawerOpen(false)
    }

    if (typeof desktopMedia.addEventListener === 'function') {
      desktopMedia.addEventListener('change', handleBreakpointChange)
      return () => desktopMedia.removeEventListener('change', handleBreakpointChange)
    }
    desktopMedia.addListener(handleBreakpointChange)
    return () => desktopMedia.removeListener(handleBreakpointChange)
  }, [])

  const closeMobileDrawer = useCallback(() => {
    setIsMobileDrawerOpen(false)
  }, [])

  const TABLET_LANDSCAPE_MEDIA_QUERY =
    '(min-width: 768px) and (max-width: 1279px) and (orientation: landscape), (min-width: 1024px) and (max-width: 1366px) and (orientation: landscape) and (hover: none) and (pointer: coarse)'

  const handleMenuToggle = useCallback(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia(TABLET_LANDSCAPE_MEDIA_QUERY).matches) return
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setIsDesktopSidebarOpen((prev) => !prev)
    } else if (window.matchMedia('(min-width: 768px)').matches) {
      setIsProfileMenuOpen(false)
      setIsPosSellOpen(false)
      setIsAllOptionsOpen(false)
      setIsInvoiceOpen(false)
      setIsMobileDrawerOpen((prev) => !prev)
    }
  }, [TABLET_LANDSCAPE_MEDIA_QUERY])

  useEffect(() => {
    if (!isMobileDrawerOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileDrawerOpen(false)
      }
    }
    const mobileQuery = window.matchMedia('(max-width: 767px)')
    const landscapeQuery = window.matchMedia(TABLET_LANDSCAPE_MEDIA_QUERY)
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsMobileDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    mobileQuery.addEventListener('change', handleViewportChange)
    landscapeQuery.addEventListener('change', handleViewportChange)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      mobileQuery.removeEventListener('change', handleViewportChange)
      landscapeQuery.removeEventListener('change', handleViewportChange)
    }
  }, [isMobileDrawerOpen, TABLET_LANDSCAPE_MEDIA_QUERY])

  // Hide-on-scroll header behavior strictly on mobile & tablet viewports (always visible on desktop)
  useEffect(() => {
    setIsHeaderHidden(false)
    lastScrollYRef.current = 0
  }, [pathname, searchParams])

  useEffect(() => {
    if (isProfileMenuOpen || isMobileDrawerOpen || isPosSellOpen || isAllOptionsOpen || isInvoiceOpen) {
      setIsHeaderHidden(false)
    }
  }, [isProfileMenuOpen, isMobileDrawerOpen, isPosSellOpen, isAllOptionsOpen, isInvoiceOpen])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const desktopQuery = window.matchMedia('(min-width: 1280px)')
    const landscapeTabletQuery = window.matchMedia(TABLET_LANDSCAPE_MEDIA_QUERY)
    let rafId: number | null = null

    const isDesktopVisibleOnly = () => desktopQuery.matches && !landscapeTabletQuery.matches

    const handleScroll = (event: Event) => {
      if (isDesktopVisibleOnly()) {
        setIsHeaderHidden(false)
        return
      }
      if (isProfileMenuOpen || isMobileDrawerOpen || isPosSellOpen || isAllOptionsOpen || isInvoiceOpen) {
        setIsHeaderHidden(false)
        return
      }

      const target = event.target
      const currentY =
        target === document || target === window
          ? window.scrollY
          : target instanceof HTMLElement
            ? target.scrollTop
            : window.scrollY

      if (rafId !== null) return
      rafId = window.requestAnimationFrame(() => {
        rafId = null
        const prevY = lastScrollYRef.current
        const delta = currentY - prevY

        if (currentY <= 48) {
          setIsHeaderHidden(false)
        } else if (Math.abs(delta) >= 8) {
          if (delta > 0 && currentY > 72) {
            setIsHeaderHidden(true)
          } else if (delta < 0) {
            setIsHeaderHidden(false)
          }
        }
        lastScrollYRef.current = Math.max(0, currentY)
      })
    }

    const handleBreakpointChange = () => {
      if (isDesktopVisibleOnly()) {
        setIsHeaderHidden(false)
      }
    }

    const scrollContainer = scrollContainerRef.current
    window.addEventListener('scroll', handleScroll, { passive: true })
    scrollContainer?.addEventListener('scroll', handleScroll, { passive: true })
    desktopQuery.addEventListener('change', handleBreakpointChange)
    landscapeTabletQuery.addEventListener('change', handleBreakpointChange)

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', handleScroll)
      scrollContainer?.removeEventListener('scroll', handleScroll)
      desktopQuery.removeEventListener('change', handleBreakpointChange)
      landscapeTabletQuery.removeEventListener('change', handleBreakpointChange)
    }
  }, [TABLET_LANDSCAPE_MEDIA_QUERY, isProfileMenuOpen, isMobileDrawerOpen, isPosSellOpen, isAllOptionsOpen, isInvoiceOpen])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleThemeChange = async (newTheme: string) => {
    setTheme(newTheme)
    
    // Also persist to Supabase
    try {
      // Use the newly set theme explicitly
      const targetTheme = newTheme
      
      const { data } = await supabase
        .from('app_settings')
        .select('settings')
        .eq('id', 'global')
        .single()
      
      const currentSettings = data?.settings || {}
      const updatedSettings = {
        ...(typeof currentSettings === 'object' ? currentSettings : {}),
        system: {
          ...((currentSettings as any)?.system || {}),
          theme: targetTheme
        }
      }
      
      await supabase
        .from('app_settings')
        .upsert({ 
          id: 'global', 
          settings: updatedSettings, 
          updated_at: new Date().toISOString() 
        })
    } catch (e) {
      console.error('Failed to save theme preference', e)
    }
  }

  useEffect(() => {
    setIsMobileDrawerOpen(false)
  }, [pathname, searchParams])

  useEffect(() => {
    const isAnyOverlayOpen =
      isMobileDrawerOpen ||
      isPosSellOpen ||
      isAllOptionsOpen ||
      isInvoiceOpen ||
      unauthorizedAlert.isOpen

    if (!isAnyOverlayOpen) return

    const scrollY = window.scrollY
    const lockedPath = window.location.pathname
    const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth)

    const htmlStyle = document.documentElement.style
    const bodyStyle = document.body.style

    const prevHtmlOverflow = htmlStyle.overflow
    const prevHtmlOverscroll = htmlStyle.overscrollBehavior
    const prevBodyOverflow = bodyStyle.overflow
    const prevBodyPosition = bodyStyle.position
    const prevBodyTop = bodyStyle.top
    const prevBodyLeft = bodyStyle.left
    const prevBodyRight = bodyStyle.right
    const prevBodyWidth = bodyStyle.width
    const prevBodyPaddingRight = bodyStyle.paddingRight

    htmlStyle.overflow = 'hidden'
    htmlStyle.overscrollBehavior = 'none'
    bodyStyle.overflow = 'hidden'
    bodyStyle.position = 'fixed'
    bodyStyle.top = `-${scrollY}px`
    bodyStyle.left = '0'
    bodyStyle.right = '0'
    bodyStyle.width = '100%'
    if (scrollbarWidth > 0) {
      bodyStyle.paddingRight = `${scrollbarWidth}px`
    }

    return () => {
      htmlStyle.overflow = prevHtmlOverflow
      htmlStyle.overscrollBehavior = prevHtmlOverscroll
      bodyStyle.overflow = prevBodyOverflow
      bodyStyle.position = prevBodyPosition
      bodyStyle.top = prevBodyTop
      bodyStyle.left = prevBodyLeft
      bodyStyle.right = prevBodyRight
      bodyStyle.width = prevBodyWidth
      bodyStyle.paddingRight = prevBodyPaddingRight

      if (window.location.pathname === lockedPath) {
        window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' as ScrollBehavior })
      }
    }
  }, [isMobileDrawerOpen, isPosSellOpen, isAllOptionsOpen, isInvoiceOpen, unauthorizedAlert.isOpen])

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  const renderSidebarHeader = (isDrawer: boolean) => {
    const showLabels = isDrawer || isDesktopSidebarOpen
    return (
      <div
        className={cn(
          "flex items-center gap-3.5 border-b border-slate-100/80 dark:border-slate-800/60 shrink-0",
          isDrawer ? "px-5 py-4 min-h-[62px]" : "p-6 lg:p-7",
          !showLabels && "justify-center px-0"
        )}
      >
        <div className="w-11 h-11 bg-slate-100 dark:bg-slate-800 rounded-[1.25rem] flex items-center justify-center text-slate-900 dark:text-white shadow-xl shadow-slate-900/5 dark:shadow-white/5 shrink-0 overflow-hidden relative">
          {businessLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={businessLogo}
              alt={businessName}
              className="w-full h-full object-cover"
              style={{
                objectPosition: `${businessLogoX ?? 50}% ${businessLogoY ?? 50}%`,
                transform: `translate(${((businessLogoX ?? 50) - 50)}%, ${((businessLogoY ?? 50) - 50)}%) scale(${(businessLogoZoom ?? 100) / 100})`,
                transformOrigin: 'center'
              }}
              referrerPolicy="no-referrer"
            />
          ) : (
            <Armchair size={24} />
          )}
        </div>
        {showLabels && (
          <div className="flex flex-col min-w-0 flex-1">
            <span className="font-display font-extrabold text-slate-900 dark:text-slate-50 text-base leading-tight break-words">
              {businessName}
            </span>
          </div>
        )}
        {isDrawer && (
          <button
            type="button"
            id="mobile-drawer-close-button"
            onClick={closeMobileDrawer}
            className="p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white transition-colors active:scale-95 shrink-0"
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        )}
      </div>
    )
  }

  const renderSidebarNav = (isDrawer: boolean) => {
    const showLabels = isDrawer || isDesktopSidebarOpen
    return (
      <nav
        className={cn(
          "flex-1 overflow-y-auto overscroll-contain p-4 space-y-1.5 custom-scrollbar",
          isDrawer && "pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        )}
      >
        {menuItems.map((item) => {
          const hasActiveSubItem = item.subItems?.some(sub => isItemActive(sub.href))
          const isActive = isItemActive(item.href) && !hasActiveSubItem
          const isExpanded = (hasActiveSubItem || pathname?.startsWith(item.href) || expandedItems[item.name]) && showLabels

          return (
            <div key={item.name} className="space-y-1">
              {item.subItems ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!isDrawer && !isDesktopSidebarOpen) {
                      setIsDesktopSidebarOpen(true)
                      setExpandedItems({ [item.name]: true })
                    } else {
                      toggleExpand(item.name)
                    }
                  }}
                  onMouseEnter={() => {
                    item.subItems?.forEach((sub: any) =>
                      handlePrefetchIntent(sub.href, sub.permission || item.permission)
                    )
                  }}
                  className={cn(
                    "flex items-center gap-3.5 px-4 py-3 rounded-2xl transition-colors duration-200 group relative w-full text-left",
                    isActive
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold shadow-lg shadow-slate-900/10 dark:shadow-white/5"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100",
                    !showLabels && "justify-center px-0"
                  )}
                  title={!showLabels ? item.name : undefined}
                >
                  <item.icon
                    size={19}
                    className={cn(
                      "transition-transform group-hover:scale-110 shrink-0",
                      isActive ? "text-white dark:text-slate-900" : "text-slate-900 dark:text-slate-200"
                    )}
                  />
                  {showLabels && (
                    <>
                      <span className="whitespace-nowrap flex-1 text-[13px] tracking-tight">{item.name}</span>
                      <ChevronRight
                        size={14}
                        className={cn(
                          "transition-transform duration-200 shrink-0",
                          isActive ? "text-white dark:text-slate-900" : "text-slate-500 dark:text-slate-400",
                          isExpanded && "rotate-90"
                        )}
                      />
                    </>
                  )}
                </button>
              ) : (
                <Link
                  href={item.href}
                  prefetch={true}
                  onMouseEnter={() => handlePrefetchIntent(item.href, item.permission)}
                  onFocus={() => handlePrefetchIntent(item.href, item.permission)}
                  onTouchStart={() => handlePrefetchIntent(item.href, item.permission)}
                  onClick={(e) => {
                    if (!hasPermission(item.permission)) {
                      e.preventDefault();
                      setUnauthorizedAlert({ isOpen: true, requiredPermission: item.permission });
                    } else if (isDrawer) {
                      closeMobileDrawer();
                    }
                  }}
                  className={cn(
                    "flex items-center gap-3.5 px-4 py-3 rounded-2xl transition-colors duration-200 group relative",
                    isActive
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold shadow-lg shadow-slate-900/10 dark:shadow-white/5"
                      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 hover:text-slate-900 dark:hover:text-slate-100",
                    !showLabels && "justify-center px-0"
                  )}
                  title={!showLabels ? item.name : undefined}
                >
                  <item.icon
                    size={19}
                    className={cn(
                      "transition-transform group-hover:scale-110 shrink-0",
                      isActive ? "text-white dark:text-slate-900" : "text-slate-900 dark:text-slate-200"
                    )}
                  />
                  {showLabels && <span className="whitespace-nowrap flex-1 text-[13px] tracking-tight">{item.name}</span>}
                </Link>
              )}

              {item.subItems && isExpanded && showLabels && (
                <div className="ml-5 pl-4 border-l-2 border-slate-100 dark:border-slate-800/50 space-y-1 mt-1">
                  {item.subItems.map((sub: any) => {
                    const isSubActive = isItemActive(sub.href)
                    return (
                      <Link
                        key={sub.name}
                        href={sub.href}
                        prefetch={true}
                        onMouseEnter={() => handlePrefetchIntent(sub.href, sub.permission || item.permission)}
                        onFocus={() => handlePrefetchIntent(sub.href, sub.permission || item.permission)}
                        onTouchStart={() => handlePrefetchIntent(sub.href, sub.permission || item.permission)}
                        onClick={(e) => {
                          const permToCheck = sub.permission || item.permission;
                          if (!hasPermission(permToCheck)) {
                            e.preventDefault();
                            setUnauthorizedAlert({ isOpen: true, requiredPermission: permToCheck });
                          } else if (isDrawer) {
                            closeMobileDrawer();
                          }
                        }}
                        className={cn(
                          "flex items-center gap-3 px-4 py-2.5 rounded-xl text-[12px] font-bold transition-colors duration-200",
                          isSubActive
                            ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                        )}
                      >
                        <sub.icon
                          size={14}
                          className={cn(
                            "shrink-0",
                            isSubActive ? "text-white dark:text-slate-900" : "text-slate-700 dark:text-slate-300"
                          )}
                        />
                        <span>{sub.name}</span>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </nav>
    )
  }

  return (
    <div className="min-h-screen flex max-w-full overflow-x-clip">
      <PrefetchManager hasPermission={hasPermission} />

      {/* Tablet Side Drawer (768px - 1023px; disabled on mobile < 768px for performance) */}
      <AnimatePresence>
        {isMobileDrawerOpen && (
          <>
            <motion.div
              id="tablet-drawer-backdrop"
              key="mobile-sidebar-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
              onClick={closeMobileDrawer}
              aria-hidden="true"
              className="hidden md:block lg:hidden fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] z-[100] touch-none"
            />
            <motion.aside
              id="tablet-drawer"
              key="mobile-sidebar-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Navigation menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.26, ease: [0.32, 0.72, 0, 1] }}
              className="hidden md:flex lg:hidden fixed inset-y-0 left-0 z-[110] w-[280px] sm:w-[300px] max-w-[85vw] h-[100dvh] bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800/80 shadow-2xl flex-col will-change-transform"
            >
              {renderSidebarHeader(true)}
              {renderSidebarNav(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Desktop Collapsible Sidebar (>= 1024px) */}
      <motion.aside
        id="desktop-sidebar"
        initial={false}
        animate={{
          width: isDesktopSidebarOpen ? 260 : 80,
        }}
        transition={{ type: 'tween', duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        className="hidden lg:flex lg:sticky lg:top-0 lg:z-30 h-screen shrink-0 bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800/50 overflow-hidden flex-col"
      >
        {renderSidebarHeader(false)}
        {renderSidebarNav(false)}
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 bg-slate-50/50 dark:bg-black max-w-full overflow-x-clip">
        {/* Top Navbar (hide-on-scroll on mobile/tablet only; always visible on desktop xl+) */}
        <header
          id="dashboard-header"
          className={cn(
            "h-[62px] bg-white/80 dark:bg-slate-950/80 backdrop-blur-xl border-b border-slate-100 dark:border-slate-800/50 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-10 sticky top-0 z-[50] transition-transform duration-300 ease-out will-change-transform xl:translate-y-0",
            isHeaderHidden ? "-translate-y-full header-hidden" : "translate-y-0"
          )}
        >
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
            {/* Tablet & Desktop (>= 768px): Side menu toggle button */}
            <button
              type="button"
              onClick={handleMenuToggle}
              className="hidden md:flex p-2.5 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-900 rounded-xl transition-colors active:scale-95 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 items-center justify-center shrink-0 cursor-pointer"
              aria-label={isMobileDrawerOpen ? 'Close menu' : 'Toggle menu'}
              aria-expanded={isMobileDrawerOpen || isDesktopSidebarOpen}
              id="menu-button"
            >
              {/* Tablet icon (zero SSR/hydration flicker) */}
              <span className="lg:hidden flex items-center justify-center">
                {isMobileDrawerOpen ? <X size={20} /> : <Menu size={20} />}
              </span>
              {/* Desktop icon (zero SSR/hydration flicker) */}
              <span className="hidden lg:flex items-center justify-center">
                {isDesktopSidebarOpen ? <X size={20} /> : <Menu size={20} />}
              </span>
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h1
                id="header-page-title"
                className="text-base sm:text-lg lg:text-xl font-display font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate leading-tight"
              >
                {pageTitle}
              </h1>
              {badge && <div className="shrink-0">{badge}</div>}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div 
              onClick={() => checkDb(true)}
              className={cn(
                "flex items-center justify-center w-8 h-8 rounded-2xl border transition-all duration-300 cursor-pointer select-none active:scale-95 group shadow-sm",
                dbStatus === 'connected' ? "bg-emerald-500/5 border-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 hover:border-emerald-500/30" : 
                dbStatus === 'error' ? "bg-rose-500/5 border-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30" : 
                "bg-amber-500/5 border-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 hover:border-amber-500/30"
              )}
              title={
                isRefreshing
                  ? 'Database Refreshing...'
                  : dbStatus === 'connected'
                  ? 'Database Live (Click to refresh)'
                  : dbStatus === 'error'
                  ? 'Database Disconnected (Click to re-check)'
                  : 'Checking Connection...'
              }
            >
              {/* Dynamic Status/Database Icon Container */}
              <div className="relative flex items-center justify-center shrink-0 w-4 h-4">
                {isRefreshing ? (
                  <svg className="animate-spin h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                ) : (
                  <>
                    <Database size={13} className="shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    <span className="absolute -top-0.5 -right-0.5 flex h-1.5 w-1.5">
                      {dbStatus === 'connected' && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span className={cn(
                        "relative inline-flex rounded-full h-1.5 w-1.5 transition-colors duration-300",
                        dbStatus === 'connected' ? "bg-emerald-500" : 
                        dbStatus === 'error' ? "bg-rose-500" : "bg-amber-500"
                      )} />
                    </span>
                  </>
                )}
              </div>
            </div>

            {mounted && (
              <button
                onClick={() => handleThemeChange(currentTheme === 'dark' ? 'light' : 'dark')}
                className="py-[5.5px] px-3 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-2xl transition-all duration-300 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center active:scale-90"
                title={currentTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              >
                {currentTheme === 'dark' ? (
                  <Sun size={18} className="text-amber-500" />
                ) : (
                  <Moon size={18} className="text-slate-600" />
                )}
              </button>
            )}
            {/* User Dropdown Menu */}
            <div className="relative flex items-center" ref={profileMenuRef}>
              <button
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                className="w-10 h-10 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center font-display font-black text-xs shadow-lg shadow-slate-900/10 dark:shadow-white/5 border-2 border-slate-100 dark:border-slate-800 ring-1 ring-slate-200 dark:ring-slate-700 transition-all hover:scale-105 active:scale-95 overflow-hidden group shrink-0"
                id="user-profile-button"
              >
                {headerAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={headerAvatarUrl}
                    alt={user?.name || 'User avatar'}
                    onError={() => setAvatarLoadFailed(true)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : user ? (
                  <span className="group-hover:scale-110 transition-transform">
                    {(user.name || user.username || user.email || 'U').trim().charAt(0).toUpperCase()}
                  </span>
                ) : (
                  <User size={18} />
                )}
              </button>

              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ type: 'spring', damping: 25, stiffness: 400 }}
                    className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.15)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.3)] overflow-hidden z-[75] p-1"
                    id="user-profile-dropdown"
                  >
                    <div className="p-4 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800/50 mb-2">
                      <div className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center text-white font-black text-lg shadow-lg shadow-amber-500/20 shrink-0 overflow-hidden">
                        {headerAvatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={headerAvatarUrl}
                            alt={user?.name || 'User avatar'}
                            onError={() => setAvatarLoadFailed(true)}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : user ? (
                          (user.name || user.username || user.email || 'U').trim().charAt(0).toUpperCase()
                        ) : (
                          <User size={24} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[14px] font-bold text-slate-900 dark:text-slate-100 truncate capitalize">
                          {user?.name || user?.email?.split('@')[0].replace(/[._-]/g, ' ') || user?.username || 'Guest User'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-medium">
                          {user?.email || user?.phone || user?.username || 'guest@example.com'}
                        </p>
                      </div>
                    </div>
                    
                    <div className="px-2 py-1 space-y-1">
                      <Link 
                        href="/profile"
                        id="header-my-profile-link"
                        onClick={() => setIsProfileMenuOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-[13px] font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-all text-left"
                      >
                        <UserCog size={18} className="text-slate-400" />
                        My Profile
                      </Link>
                      <button 
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          handleLogout();
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-[13px] font-bold text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-all text-left"
                      >
                        <LogOut size={18} />
                        Sign Out
                      </button>
                    </div>

                    <div className="mt-2 p-3 bg-slate-100/50 dark:bg-slate-900/50 border border-slate-200/50 dark:border-slate-800/50 rounded-2xl">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest">Global Status</span>
                        <div 
                          onClick={() => checkDb(true)}
                          className="flex items-center gap-2 cursor-pointer select-none group"
                          title="Click to refresh database connection"
                        >
                          <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
                            {isRefreshing ? (
                              <svg className="animate-spin h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                            ) : (
                              <>
                                <span className={cn(
                                  "w-1.5 h-1.5 rounded-full transition-all duration-300",
                                  dbStatus === 'connected' ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]" : 
                                  dbStatus === 'error' ? "bg-rose-500" : "bg-amber-500"
                                )} />
                                {dbStatus === 'connected' && (
                                  <span className="absolute inset-0.5 rounded-full bg-emerald-500 animate-ping opacity-25" />
                                )}
                              </>
                            )}
                          </div>
                          <span className={cn(
                            "text-[10px] font-extrabold tracking-wide uppercase transition-all group-hover:underline",
                            dbStatus === 'connected' ? "text-emerald-600 dark:text-emerald-400" : 
                            dbStatus === 'error' ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400"
                          )}>
                            {isRefreshing ? 'Refreshing' : dbStatus === 'connected' ? 'Connected' : dbStatus === 'error' ? 'Disconnected' : 'Syncing'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div ref={scrollContainerRef} id="dashboard-page-content" className="flex-1 overflow-y-auto overflow-x-clip p-4 pb-24 lg:p-8 lg:pb-24 xl:pb-8">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </div>
      </main>
        {/* Mobile & Tablet Landscape Bottom Navigation */}
        <nav id="mobile-bottom-nav" className="fixed bottom-0 left-0 w-full bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 xl:hidden flex items-center justify-around p-2 z-[60] pb-safe">
          <Link 
            href="/"
            prefetch={true}
            onTouchStart={() => handlePrefetchIntent('/', 'Dashboard')}
            onClick={(e) => {
              if (!hasPermission('Dashboard')) {
                e.preventDefault();
                setUnauthorizedAlert({ isOpen: true, requiredPermission: 'Dashboard' });
              }
            }}
            className="flex flex-col items-center gap-0.5 p-1 rounded-lg"
          >
            <Home size={22} className={cn("text-slate-900 dark:text-slate-100", pathname === '/' ? "font-bold" : "")} />
            <span className={cn("text-[10px] font-medium", pathname === '/' ? "text-slate-900 dark:text-white font-bold" : "text-slate-400")}>Home</span>
          </Link>
          <button 
            type="button"
            onClick={() => {
              setIsMobileDrawerOpen(false);
              setIsAllOptionsOpen(false);
              setIsInvoiceOpen(false);
              setIsPosSellOpen(!isPosSellOpen);
            }}
            className={cn("flex flex-col items-center gap-0.5 p-1 rounded-lg", pathname?.startsWith('/pos-') || pathname === '/solo-wood' ? "text-slate-900 dark:text-white" : "text-slate-400")}
          >
            <Zap size={22} className="text-slate-900 dark:text-slate-100" />
            <span className={cn("text-[10px] font-medium", pathname?.startsWith('/pos-') || pathname === '/solo-wood' ? "text-slate-900 dark:text-white font-bold" : "text-slate-400")}>POS Sell</span>
          </button>
          <div className="relative -top-6">
            <button 
              type="button"
              onClick={() => {
                setIsMobileDrawerOpen(false);
                setIsPosSellOpen(false);
                setIsInvoiceOpen(false);
                setIsAllOptionsOpen(!isAllOptionsOpen);
              }}
              className="flex items-center justify-center w-14 h-14 bg-slate-900 dark:bg-white rounded-full shadow-xl shadow-slate-900/20 dark:shadow-white/10 border-4 border-slate-50 dark:border-slate-950"
            >
              {isAllOptionsOpen ? (
                <X size={26} className="text-white dark:text-slate-900 transition-transform duration-200" />
              ) : (
                <LayoutGrid size={24} className="text-white dark:text-slate-900 transition-transform duration-200" />
              )}
            </button>
          </div>
          <AnimatePresence>
            {isPosSellOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsPosSellOpen(false)}
                  className="fixed inset-0 bg-black/60 z-[80] backdrop-blur-sm touch-none"
                />
                <motion.div
                  initial={{ opacity: 0, y: 100 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 100 }}
                  className="fixed bottom-24 left-4 right-4 bg-white dark:bg-slate-900 p-5 rounded-3xl z-[85] shadow-2xl flex flex-col"
                >
                  <div className="grid grid-cols-3 gap-x-3 gap-y-5">
                    {[
                      { name: 'Solo Wood', icon: Trees, href: '/solo-wood' },
                      { name: 'POS Wood', icon: Trees, href: '/pos-wood' },
                      { name: 'POS Furniture', icon: Armchair, href: '/pos-furniture' },
                    ].map(item => (
                      <Link 
                        key={item.name} 
                        href={item.href}
                        prefetch={true}
                        onMouseEnter={() => handlePrefetchIntent(item.href)}
                        onTouchStart={() => handlePrefetchIntent(item.href)}
                        onClick={() => setIsPosSellOpen(false)} 
                        className="flex flex-col items-center gap-1.5 p-1 rounded-xl transition-all active:scale-95 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-800/80 flex items-center justify-center text-slate-700 dark:text-slate-200 shadow-sm">
                          <item.icon size={22} style={{ color: '#000000' }} className="shrink-0" />
                        </div>
                        <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 text-center leading-tight break-words max-w-[80px]">
                          {item.name}
                        </span>
                      </Link>
                    ))}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {isAllOptionsOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsAllOptionsOpen(false)}
                  className="fixed inset-0 bg-black/60 z-[80] backdrop-blur-sm touch-none"
                />
                <motion.div
                  initial={{ opacity: 0, y: 100 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 100 }}
                  className="fixed bottom-24 left-4 right-4 bg-white dark:bg-slate-900 p-5 rounded-3xl z-[85] shadow-2xl max-h-[70vh] overflow-y-auto overscroll-contain flex flex-col"
                >
                  
                  <div className="grid grid-cols-3 gap-x-3 gap-y-5 pb-4">
                    {[
                      { name: 'Solo Wood', icon: Trees, href: '/solo-wood', permission: 'solo wood' },
                      { name: 'POS Wood', icon: Trees, href: '/pos-wood', permission: 'pos wood' },
                      { name: 'POS Furniture', icon: Armchair, href: '/pos-furniture', permission: 'pos furniture' },
                      { name: 'Furniture Invoices', icon: Armchair, href: '/invoice?type=Furniture', permission: 'Furniture Invoices' },
                      { name: 'Wood Invoices', icon: Trees, href: '/invoice?type=Wood', permission: 'Wood Invoices' },
                      { name: 'Bills', icon: Receipt, href: '/bills', permission: 'Bills & Expenses' },
                      { name: 'Customer', icon: Users, href: '/customer', permission: 'Customer' },
                      { name: 'Customer Statement', icon: UserCircle, href: '/customer-statement', permission: 'Customer Statement' },
                      { name: 'Furniture Inventory', icon: ShoppingBag, href: '/furniture-inventory', permission: 'Furniture Inventory' },
                      { name: 'Furniture Category', icon: Tags, href: '/furniture-category', permission: 'Furniture Category' },
                      { name: 'Wood Category', icon: Trees, href: '/wood-category', permission: 'Wood Category' },
                      { name: 'Wood Inventory', icon: Box, href: '/wood-inventory', permission: 'Wood Inventory' },
                      { name: 'Staff', icon: UserCog, href: '/staff', permission: 'Staff' },
                      { name: 'Staff Statement', icon: History, href: '/staff-statement', permission: 'Staff Statement' },
                      { name: 'SMS', icon: MessageSquare, href: '/sms', permission: 'SMS' },
                      { name: 'Transactions', icon: ArrowLeftRight, href: '/transactions', permission: 'Transaction' },
                      { name: 'Reports', icon: BarChart3, href: '/reports', permission: 'Reports' },
                      { name: 'Settings', icon: UserCog, href: '/settings', permission: 'Settings' },
                    ].map(item => (
                      <Link 
                        key={item.name} 
                        href={item.href}
                        prefetch={true}
                        onMouseEnter={() => handlePrefetchIntent(item.href, item.permission)}
                        onTouchStart={() => handlePrefetchIntent(item.href, item.permission)}
                        onClick={(e) => {
                          if (!hasPermission(item.permission)) {
                            e.preventDefault();
                            setUnauthorizedAlert({ isOpen: true, requiredPermission: item.permission });
                          } else {
                            setIsAllOptionsOpen(false);
                          }
                        }} 
                        className="flex flex-col items-center gap-1.5 p-1 rounded-xl transition-all active:scale-95 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-800/80 flex items-center justify-center text-slate-700 dark:text-slate-200 shadow-sm">
                          <item.icon size={22} style={{ color: '#000000' }} className="shrink-0" />
                        </div>
                        <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 text-center leading-tight break-words max-w-[80px]">
                          {item.name}
                        </span>
                      </Link>
                    ))}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {isInvoiceOpen && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsInvoiceOpen(false)}
                  className="fixed inset-0 bg-black/60 z-[80] backdrop-blur-sm touch-none"
                />
                <motion.div
                  initial={{ opacity: 0, y: 100 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 100 }}
                  className="fixed bottom-24 left-4 right-4 bg-white dark:bg-slate-900 p-5 rounded-3xl z-[85] shadow-2xl flex flex-col"
                >
                  <div className="grid grid-cols-2 gap-x-3 gap-y-5">
                    {[
                      { name: 'Furniture Invoices', icon: Armchair, href: '/invoice?type=Furniture', permission: 'Furniture Invoices' },
                      { name: 'Wood Invoices', icon: Trees, href: '/invoice?type=Wood', permission: 'Wood Invoices' },
                    ].map(item => (
                      <Link 
                        key={item.name} 
                        href={item.href}
                        prefetch={true}
                        onMouseEnter={() => handlePrefetchIntent(item.href, item.permission)}
                        onTouchStart={() => handlePrefetchIntent(item.href, item.permission)}
                        onClick={(e) => {
                          if (!hasPermission(item.permission)) {
                            e.preventDefault();
                            setUnauthorizedAlert({ isOpen: true, requiredPermission: item.permission });
                          } else {
                            setIsInvoiceOpen(false);
                          }
                        }} 
                        className="flex flex-col items-center gap-1.5 p-1 rounded-xl transition-all active:scale-95 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      >
                        <div className="w-12 h-12 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-800/80 flex items-center justify-center text-slate-700 dark:text-slate-200 shadow-sm">
                          <item.icon size={22} style={{ color: '#000000' }} className="shrink-0" />
                        </div>
                        <span className="text-[10px] font-bold text-slate-700 dark:text-slate-300 text-center leading-tight break-words max-w-[80px]">
                          {item.name}
                        </span>
                      </Link>
                    ))}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
          <button 
            type="button"
            onClick={(e) => {
              if (!hasPermission('Furniture Invoices') && !hasPermission('Wood Invoices')) {
                e.preventDefault();
                setUnauthorizedAlert({ isOpen: true, requiredPermission: 'Invoices' });
              } else {
                setIsMobileDrawerOpen(false);
                setIsPosSellOpen(false);
                setIsAllOptionsOpen(false);
                setIsInvoiceOpen(!isInvoiceOpen);
              }
            }}
            className="flex flex-col items-center gap-0.5 p-1 rounded-lg"
          >
            <FileText size={22} className={cn("text-slate-900 dark:text-slate-100", pathname === '/invoice' ? "font-bold" : "")} />
            <span className={cn("text-[10px] font-medium", pathname === '/invoice' ? "text-slate-900 dark:text-white font-bold" : "text-slate-400")}>Invoice</span>
          </button>
          <Link 
            href="/transactions"
            prefetch={true}
            onTouchStart={() => handlePrefetchIntent('/transactions', 'Transaction')}
            onClick={(e) => {
              if (!hasPermission('Transaction')) {
                e.preventDefault();
                setUnauthorizedAlert({ isOpen: true, requiredPermission: 'Transaction' });
              }
            }}
            className="flex flex-col items-center gap-0.5 p-1 rounded-lg"
          >
            <ArrowLeftRight size={22} style={{ color: '#000000' }} className={cn(pathname === '/transactions' ? "font-bold" : "")} />
            <span className={cn("text-[10px] font-medium", pathname === '/transactions' ? "text-slate-900 dark:text-white font-bold" : "text-slate-400")}>Transaction</span>
          </Link>
        </nav>

        <AnimatePresence>
          {unauthorizedAlert.isOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setUnauthorizedAlert({ isOpen: false })}
                className="fixed inset-0 bg-black/60 z-[9998] backdrop-blur-sm"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm bg-white dark:bg-slate-900 p-6 rounded-3xl z-[9999] shadow-2xl flex flex-col items-center text-center"
              >
                <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-red-600 dark:text-red-400 mb-4">
                  <ShieldAlert size={32} />
                </div>
                <h3 className="text-xl font-display font-extrabold text-slate-900 dark:text-white mb-2">Access Denied</h3>
                <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
                  আপনার এই পেইজটি দেখার অনুমতি নেই। এই পেইজটির জন্য <strong className="text-slate-900 dark:text-white">{unauthorizedAlert.requiredPermission}</strong> অ্যাক্সেস প্রয়োজন।
                </p>
                <button
                  onClick={() => setUnauthorizedAlert({ isOpen: false })}
                  className="w-full py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold rounded-xl transition-all hover:opacity-90 active:scale-[0.98]"
                >
                  Okay
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
        <OnboardingModal />
    </div>
  )
}
