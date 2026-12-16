'use client'

import React, { useState, useEffect } from 'react'
import QRCode from "react-qr-code"
import { cn, parseDateSafe } from '@/lib/utils'
import { supabase } from '@/lib/supabase'
import { getDisplayInvoiceId } from '@/lib/invoice'
import { getSynchronousBusiness, getSynchronousSettings, setSynchronousSettings } from '@/lib/settingsCache'

interface InvoicePrintProps {
  invoice: any
  size: 'A4' | 'A5' | 'POS' | 'POS 2' | 'Chalan'
}

function InvoicePrint({ invoice, size }: InvoicePrintProps) {
  // Synchronous initialization ensures zero render delay on frame 0
  const [settings, setSettings] = useState<any>(() => getSynchronousSettings())
  const [savedTags, setSavedTags] = useState<Array<{ name: string; wood_name: string; sell_price: number }>>(() =>
    Array.isArray(invoice?.woodTags)
      ? invoice.woodTags.map((t: any) => ({
          name: String(t.name || '').trim(),
          wood_name: String(t.wood_name || '').trim(),
          sell_price: Number(t.sell_price || 0)
        }))
      : []
  )

  let currentUserId: string | null = null;
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('custom_user');
      if (stored) {
        currentUserId = JSON.parse(stored).id;
      }
    } catch (e) {}
  }

  useEffect(() => {
    let isMounted = true
    const fetchSettingsAndTags = async () => {
      try {
        const [settingsRes, tagsRes] = await Promise.all([
          supabase
            .from('app_settings')
            .select('settings')
            .eq('id', 'global')
            .maybeSingle(),
          supabase
            .from('wood_category_tag')
            .select('*')
        ])
        
        if (isMounted && settingsRes.data && settingsRes.data.settings) {
          setSettings(settingsRes.data.settings)
          setSynchronousSettings(settingsRes.data.settings, currentUserId || undefined)
        }
        if (isMounted && tagsRes.data && tagsRes.data.length > 0) {
          setSavedTags(tagsRes.data.map((t: any) => ({
            name: String(t.name || '').trim(),
            wood_name: String(t.wood_name || '').trim(),
            sell_price: Number(t.sell_price || 0)
          })))
        }
      } catch (e) {
        console.error('Failed to fetch settings from Supabase', e)
      }
    }
    fetchSettingsAndTags()
    return () => { isMounted = false }
  }, [currentUserId])

  if (!invoice) return null

  // Synchronously compute business profile with 0ms delay
  const syncFallbackBiz = getSynchronousBusiness(invoice?.business)
  const userBiz = currentUserId ? settings?.business_by_user?.[currentUserId] : null;
  const business = (userBiz && userBiz.name)
    ? { ...syncFallbackBiz, ...userBiz }
    : (settings?.business?.name
        ? { ...syncFallbackBiz, ...settings.business }
        : syncFallbackBiz);

  const isWood = invoice.type?.toLowerCase() === 'wood' || 
                 invoice.type?.toLowerCase() === 'solo_wood' || 
                 invoice.originalType?.toLowerCase() === 'solo_wood' || 
                 invoice.original_type?.toLowerCase() === 'solo_wood' ||
                 invoice.originalType?.toLowerCase() === 'wood' || 
                 invoice.original_type?.toLowerCase() === 'wood' ||
                 Boolean(invoice.id?.includes?.('-W-'))

  const normalizedSize = size?.toLowerCase().trim()
  const isPOS = normalizedSize === 'pos' || (!isWood && (normalizedSize === 'pos 2' || normalizedSize === 'pos2'))
  const isPOS2 = isWood && (normalizedSize === 'pos 2' || normalizedSize === 'pos2')
  const isAnyPOS = isPOS || isPOS2
  const isA5 = normalizedSize === 'a5'
  const isChalan = normalizedSize === 'chalan'
  const isA4 = normalizedSize === 'a4' || isChalan 
  const isStandardPage = isA4 || isA5 

  const showPaymentData = !isChalan ? true : (isWood ? Boolean(settings?.finance?.showPaymentOnChalan) : false)

  const formatTagDisplay = (tag: any) => {
    if (!tag) return '-'
    const str = String(tag).trim()
    if (!str || str.toUpperCase() === 'NO TAG' || str.toUpperCase() === 'NO_TAG' || str === '-') return '-'
    return str
  }

  const effectiveTags: Array<{ name: string; wood_name: string; sell_price: number }> =
    savedTags.length > 0
      ? savedTags
      : (Array.isArray(invoice?.woodTags)
          ? invoice.woodTags.map((t: any) => ({
              name: String(t.name || '').trim(),
              wood_name: String(t.wood_name || '').trim(),
              sell_price: Number(t.sell_price || 0)
            }))
          : [])

  const resolveItemTag = (item: any) => {
    const direct = formatTagDisplay(item?.tag)
    if (direct !== '-') return direct
    if (isWood && effectiveTags.length > 0) {
      const priceVal = Number(item?.sellPrice ?? item?.price ?? 0)
      if (priceVal > 0) {
        const matched = effectiveTags.find(
          t => Number(t.sell_price) > 0 && Math.abs(Number(t.sell_price) - priceVal) < 0.01
        )
        if (matched?.name) return formatTagDisplay(matched.name)
      }
    }
    return '-'
  }

  let items = Array.isArray(invoice.items) ? invoice.items.map((item: any) => {
    const rawCft = (item.cft !== undefined && item.cft !== null) ? Number(item.cft) : Number(item.quantity);
    return {
      ...item,
      treeNo: item.treeNo || item.tree_no || (isWood ? item.name : undefined),
      carNo: item.carNo || item.car_no,
      sellPrice: item.sellPrice || item.price,
      cft: isNaN(rawCft) ? 0 : rawCft,
      width: item.width !== undefined && item.width !== null ? Number(item.width) : 0,
      length: item.length !== undefined && item.length !== null ? Number(item.length) : 0,
      tag: resolveItemTag(item),
    }
  }) : []

  const isSoloWood = invoice.type?.toLowerCase() === 'solo_wood' || 
                     invoice.originalType?.toLowerCase() === 'solo_wood' || 
                     invoice.original_type?.toLowerCase() === 'solo_wood'

  if (isSoloWood && items.length > 1) {
    const mNums = items
      .map((it: any) => String(it.treeNo || it.name || '').trim())
      .filter((no: string) => /^M-\d+$/i.test(no))
      .map((no: string) => parseInt(no.replace(/^M-/i, ''), 10))
      .filter((num: number) => !isNaN(num))
    if (mNums.length >= 2 && mNums[0] > mNums[mNums.length - 1]) {
      items = [...items].reverse()
    }
  }
  const itemsSubtotal = items.reduce((sum: number, item: any) => sum + (Number(item.total) || 0), 0)
  const discountAmount = Math.round(invoice.discountType === 'percent' 
    ? (itemsSubtotal * (invoice.discount || 0) / 100) 
    : (invoice.discount || 0))
  const totalOrderAmount = Math.round(itemsSubtotal - discountAmount + (invoice.deliveryCharge || 0))

  const resolveGroupName = (tagDisplay: string, groupItems: any[]): string => {
    if (tagDisplay && tagDisplay !== '-' && effectiveTags.length > 0) {
      const matchedByTag = effectiveTags.find(
        (t: { name: string; wood_name: string }) =>
          t.name.toUpperCase() === tagDisplay.toUpperCase() && t.wood_name
      )
      if (matchedByTag?.wood_name) return matchedByTag.wood_name
    }

    for (const it of groupItems) {
      const directWood = String(it?.woodName || it?.wood_name || it?.category || '').trim()
      if (directWood) return directWood
    }

    if (effectiveTags.length > 0) {
      for (const it of groupItems) {
        const priceVal = Number(it?.sellPrice ?? it?.price ?? 0)
        if (priceVal > 0) {
          const matchedByPrice = effectiveTags.find(
            (t: { sell_price: number; wood_name: string }) =>
              Number(t.sell_price) > 0 && Math.abs(Number(t.sell_price) - priceVal) < 0.01 && t.wood_name
          )
          if (matchedByPrice?.wood_name) return matchedByPrice.wood_name
        }
      }
    }

    const uniqueNames = Array.from(
      new Set(
        groupItems
          .map((it) => String(it?.name || '').trim())
          .filter(Boolean)
      )
    )
    if (uniqueNames.length === 1) {
      return uniqueNames[0]
    }

    return '-'
  }

  // Group items by tag for POS 2 format
  const tagGroups = (() => {
    const groupsMap = new Map<string, { tag: string; name: string; items: any[]; totalQty: number; totalCft: number; totalAmount: number }>()
    items.forEach((item: any) => {
      const displayTag = formatTagDisplay(item.tag)
      const tagKey = displayTag === '-' ? '-' : displayTag.toUpperCase()
      if (!groupsMap.has(tagKey)) {
        groupsMap.set(tagKey, {
          tag: tagKey,
          name: '-',
          items: [],
          totalQty: 0,
          totalCft: 0,
          totalAmount: 0
        })
      }
      const group = groupsMap.get(tagKey)!
      group.items.push(item)
      group.totalQty += isWood ? 1 : (Number(item.quantity) || 1)
      group.totalCft += Number(item.cft) || 0
      group.totalAmount += Number(item.total) || 0
    })
    const allGroups = Array.from(groupsMap.values()).map((group) => ({
      ...group,
      name: resolveGroupName(group.tag, group.items)
    }))
    const namedGroups = allGroups.filter(g => g.tag !== '-')
    const untaggedGroups = allGroups.filter(g => g.tag === '-')
    return [...namedGroups, ...untaggedGroups]
  })()


  // Helper to format date
  const formatDate = (dateStr: string) => {
    try {
      const date = parseDateSafe(dateStr)
      return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    } catch (e) {
      return dateStr
    }
  }

  const capitalizeMethod = (method: string) => {
    if (!method) return 'Cash'
    return method.charAt(0).toUpperCase() + method.slice(1).toLowerCase()
  }

  if (isAnyPOS) {
    return (
      <div className="w-[80mm] bg-white text-black font-sans p-[12px] flex flex-col shadow-sm print:shadow-none mx-auto" style={{ fontSize: '10px' }}>
        {/* Business Header */}
        <div className="flex flex-col items-center text-center mb-[4px]">
          {business.name && (
            <h1 className="text-[18px] font-black tracking-tight leading-[1] mb-[2px] uppercase text-black">
              {business.name}
            </h1>
          )}
          <div className="text-[9px] text-black font-medium leading-[1.2] whitespace-pre-wrap text-center">
            {business.address && <p>{business.address}</p>}
            {business.phone && <p>Mobile: {business.phone}{business.secondaryPhone ? `, ${business.secondaryPhone}` : ''}</p>}
          </div>
        </div>

        <div className="border-t-[1.5px] border-black mt-[4px] pt-[4px] text-center">
          <p className="font-black uppercase text-[12px] leading-[1] text-black mb-[4px]">{isChalan ? 'CHALAN' : 'INVOICE'}</p>
        </div>
        <div className="border-t-[1.5px] border-black mb-[8px]" />

        <div className="flex justify-between items-start mb-[12px] text-black gap-[8px]">
          <div className="text-[10px] max-w-[50%] leading-[1.3]">
            <p className="font-black uppercase mb-[2px]">Customer</p>
            <p className="font-bold whitespace-pre-wrap">{invoice.customer}</p>
            {invoice.customerPhone && <p className="font-bold">{invoice.customerPhone}</p>}
            {invoice.customerAddress && <p>{invoice.customerAddress}</p>}
          </div>
          <div className="text-[10px] text-right leading-[1.3]">
            <p className="whitespace-nowrap font-bold"><span className="font-black">{isChalan ? 'Chalan ID:' : 'Invoice ID:'}</span> {getDisplayInvoiceId(invoice.id)}</p>
            <p className="whitespace-nowrap font-bold"><span className="font-black">{isChalan ? 'Chalan Date:' : 'Invoice Date:'}</span> {formatDate(isChalan ? new Date().toISOString() : invoice.date)}</p>
            {(invoice.deliveryDate || invoice.delivery_date) && !isWood && <p className="whitespace-nowrap font-bold"><span className="font-black">Delivery Date:</span> {formatDate(invoice.deliveryDate || invoice.delivery_date)}</p>}
          </div>
        </div>

        {/* Items Table */}
        <table className="w-full mb-[12px] border-collapse text-black">
          <thead>
            {isPOS2 ? (
              <tr className="border-y-[1.5px] border-black text-[9.5px] uppercase font-black leading-[1]">
                <th className="py-[6px] text-center w-[20px]">NO</th>
                <th className="py-[6px] text-left pl-[3px] pr-[3px]">NAME</th>
                <th className="py-[6px] text-center w-[34px] px-[2px]">TAG</th>
                <th className="py-[6px] text-center w-[38px]">PCS</th>
                <th className="py-[6px] text-center w-[54px]">CFT</th>
                <th className="py-[6px] text-right w-[60px]">TOTAL</th>
              </tr>
            ) : (
              <tr className="border-y-[1.5px] border-black text-[10px] uppercase font-black leading-[1]">
                <th className="py-[6px] text-center w-[24px]">NO</th>
                {isWood && <th className="py-[6px] text-center w-[24px]">CAR</th>}
                <th className="py-[6px] text-left pl-[4px]">{isWood ? '( TREE - W - L ) = SIZE' : 'Description'}</th>
                {!isWood && <th className="py-[6px] text-center w-[32px]">QTY</th>}
                {isWood ? <th className="py-[6px] text-center w-[28px]">TAG</th> : <th className="py-[6px] text-right w-[48px]">PRICE</th>}
                <th className="py-[6px] text-right w-[56px]">TOTAL</th>
              </tr>
            )}
          </thead>
          <tbody>
            {isPOS2 ? (
              tagGroups.map((group, idx) => (
                <tr key={`pos2-group-${group.tag}-${idx}`} className="text-[9.5px] border-b-[1px] border-slate-200 last:border-b-0 text-black leading-[1.2]">
                  <td className="py-[8px] text-center font-bold align-top">{idx + 1}</td>
                  <td className="py-[8px] pl-[3px] pr-[3px] font-bold text-black align-top break-words">
                    {group.name}
                  </td>
                  <td className="py-[8px] px-[2px] text-center font-bold text-black uppercase align-top">
                    {group.tag}
                  </td>
                  <td className="py-[8px] text-center font-bold text-black uppercase align-top whitespace-nowrap">
                    {group.totalQty} PCS
                  </td>
                  <td className="py-[8px] text-center font-bold text-black align-top whitespace-nowrap">
                    {group.totalCft.toFixed(4)}
                  </td>
                  <td className="py-[8px] text-right font-black text-black align-top whitespace-nowrap">
                    ৳{Number(group.totalAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 3 })}
                  </td>
                </tr>
              ))
            ) : (
              items.map((item: any, idx: number) => (
                <tr key={`pos-item-${idx}`} className="text-[10px] border-b-[1px] border-slate-200 last:border-b-0 text-black leading-[1.2]">
                  <td className="py-[8px] text-center font-bold align-top">{idx + 1}</td>
                  {isWood && <td className="py-[8px] text-center font-bold align-top">{item.treeNo?.startsWith('M-') ? 'M' : (item.carNo || '-')}</td>}
                  <td className="py-[8px] pr-[4px] pl-[4px] align-top">
                    <span className="font-bold">
                      {isWood 
                        ? `( ${item.treeNo || '-'} - ${item.width || 0}" - ${item.length || 0}' ) = ${item.cft?.toFixed(4) || 0}` 
                        : item.name}
                    </span>
                  </td>
                  {!isWood && (
                    <td className="py-[8px] text-center text-black font-bold text-[10px] align-top">
                      {item.quantity || 1} {item.unit || 'PCS'}
                    </td>
                  )}
                  {isWood ? (
                    <td className="py-[8px] text-center font-bold text-black uppercase align-top">{formatTagDisplay(item.tag)}</td>
                  ) : (
                    <td className="py-[8px] text-right font-bold text-black uppercase align-top">৳{Number(item.price || 0).toLocaleString()}</td>
                  )}
                  <td className="py-[8px] text-right font-black text-black align-top">
                    ৳{Number(item.total || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 3 })}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Totals Section */}
        <div className="w-full text-black flex flex-col gap-[4px] mt-[8px]">
          {isWood && (
            <div className="flex justify-between items-center text-[10px] font-black">
              <span className="uppercase">TOTAL CFT:</span>
              <span className="font-black">{items.reduce((sum: number, it: any) => sum + (Number(it.cft) || 0), 0).toFixed(4)}</span>
            </div>
          )}
          <div className="flex justify-between items-center text-[10px] font-bold">
            <span>Subtotal:</span>
            <span className="font-bold">৳{Math.round(itemsSubtotal || 0).toLocaleString()}</span>
          </div>

          {invoice.discount > 0 && (
            <div className="flex justify-between items-center text-[10px] font-black">
              <span>{invoice.discountType === 'percent' ? `Discount (${invoice.discount}%)` : 'Discount'}:</span>
              <span>-৳{Math.round(discountAmount || 0).toLocaleString()}</span>
            </div>
          )}

          {invoice.deliveryCharge > 0 && (
            <div className="flex justify-between items-center text-[10px] font-bold">
              <span>Delivery:</span>
              <span>৳{Math.round(invoice.deliveryCharge || 0).toLocaleString()}</span>
            </div>
          )}

          <div className="flex justify-between items-center border-[1.5px] border-b-0 border-r-0 border-l-0 border-black pt-[4px]">
            <span className="font-black text-[12px] uppercase">TOTAL:</span>
            <span className="font-black text-[14px] leading-[1]">৳{Math.round(totalOrderAmount || 0).toLocaleString()}</span>
          </div>

          {invoice.payments && invoice.payments.length > 0 ? (
            invoice.payments.map((p: any, i: number) => (
              <div key={`payment-pos-${i}`} className="flex justify-between items-center pt-[4px] font-black border-t-[1.5px] border-black text-black print:text-black">
                <span className="text-[10px] normal-case text-black">Payment On {formatDate(p.date)} ({capitalizeMethod(p.method)}) :</span>
                <span className="text-[12px] text-black print:text-black">৳{Math.round(p.amount || 0).toLocaleString()}</span>
              </div>
            ))
          ) : (invoice.paid || 0) > 0 && (
            <div className="flex justify-between items-center pt-[4px] font-black border-[1.5px] border-b-0 border-r-0 border-l-0 border-black text-black print:text-black">
              <span className="text-[10px] normal-case text-black">Payment On {formatDate(invoice.date)} ({capitalizeMethod(invoice.paymentMethod)}) :</span>
              <span className="text-[12px] text-black print:text-black">৳{Math.round(invoice.paid || 0).toLocaleString()}</span>
            </div>
          )}

          <div className="flex justify-between items-center pt-[4px] font-black border-[1.5px] border-b-0 border-r-0 border-l-0 border-black text-black print:text-black">
            <span className="text-[12px] uppercase text-black print:text-black">DUE AMOUNT:</span>
            <span className="text-[14px] text-black print:text-black">৳{Math.round(invoice.due || 0).toLocaleString()}</span>
          </div>
        </div>

        {/* Due Summary Section */}
        <div className="border-t-[1.5px] border-dashed border-black pt-[12px] mt-[16px] text-black">
          <div className="flex flex-col gap-[4px]">
            <div className="flex justify-between items-center text-[10px] font-black">
              <span>Previous Due:</span>
              <span>৳{Math.round(invoice.oldDue || 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center text-[10px] font-black">
              <span>Current Due:</span>
              <span>৳{Math.round(invoice.due || 0).toLocaleString()}</span>
            </div>
            <div className="flex justify-between items-center border-t-[1.5px] border-dotted border-black pt-[4px]">
              <span className="font-black text-[12px] uppercase">TOTAL DUE:</span>
              <span className="font-black text-[14px]">৳{Math.round((invoice.oldDue || 0) + (invoice.due || 0)).toLocaleString()}</span>
            </div>
          </div>
        </div>

        {/* QR Code Section */}
        <div className="flex flex-col items-center justify-center mt-[11px] mb-[-30px]">
          <QRCode 
            value={getDisplayInvoiceId(invoice.id)} 
            size={60}
            style={{ height: "auto", maxWidth: "100%", width: "60px" }}
            viewBox={`0 0 256 256`}
          />
        </div>

        {/* Footer Area */}
        <div className="mt-[36px] mb-0 h-[150px] text-center pt-[16px] border-[1px] border-b-0 border-r-0 border-l-0 border-slate-200">
          <p className="text-[10px] text-black font-bold mt-[-11px] mb-[3px]">Thank you for your business!</p>
          <p className="text-[9px] text-black mb-[48px]">Please keep this invoice for your records.</p>
          
          <div className="w-full flex justify-between gap-[16px] px-[8px]">
            <div className="flex flex-col items-center flex-1 mt-[38px] h-[18px]">
              <div className="w-full border-t-[1.5px] border-black mb-[4px]" />
              <p className="text-[9px] font-black text-black uppercase">CUSTOMER SIGNATURE</p>
            </div>
            <div className="flex flex-col items-center flex-1 mt-[38px] h-[18px] mb-0">
              <div className="w-full border-t-[1.5px] border-black mb-[4px]" />
              <p className="text-[9px] font-black text-black uppercase">AUTHORIZED SIGNATURE</p>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (isStandardPage) {
    const DueSummaryHeader = ({
      label, 
      value, 
      isLast, 
      labelClass, 
      valueClass,
      isCompactMode = false
    }: {
      label: string, 
      value: string|number, 
      isLast?: boolean, 
      labelClass?: string, 
      valueClass?: string,
      isCompactMode?: boolean
    }) => (
      <div className={cn(
        "flex justify-between items-center border-black",
        isCompactMode
          ? (isA5 ? "py-[0.5px] mt-[0px]" : "py-[1px] mt-[0.5px]")
          : (isA5 ? "py-[1px] mt-[1px]" : "py-0.5 mt-[1px]"),
        isLast ? (isA5 ? "border-b-[3px]" : "border-b-4") : (isA5 ? "border-b-[1.5px]" : "border-b-[2px]")
      )}>
        <span className={cn(
          "font-black uppercase",
          isCompactMode ? (isA5 ? "text-[6.5px]" : "text-[9px]") : (isA5 ? "text-[7.5px]" : "text-[10.5px]"),
          labelClass
        )}>{label}</span>
        <span className={cn(
          "font-extrabold",
          isCompactMode ? (isA5 ? "text-[6.5px]" : "text-[9px]") : (isA5 ? "text-[7.5px]" : "text-[10.5px]"),
          valueClass
        )}>{value}</span>
      </div>
    );

    const renderTable = (tableItems: any[], isCompact = false) => {
      if (!tableItems || tableItems.length === 0) return null;
      
      return (
        <table className="w-full border-collapse border-[1.5px] border-black text-black">
          <thead>
            <tr className={cn(
              "font-black uppercase border-b-[1.5px] border-black bg-black text-white print:bg-black print:text-white print:-webkit-print-color-adjust-exact",
              isCompact 
                ? (isA5 ? "text-[7.5px]" : "text-[10.5px]") 
                : (isA5 ? "text-[8.5px]" : "text-[12px]")
            )}>
              <th className={cn("py-[1px] text-center", isA5 ? "w-[22px]" : (isCompact ? "w-[28px]" : "w-[32px]"))}>NO</th>
              {isWood ? (
                <>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[22px]" : (isCompact ? "w-[28px]" : "w-[32px]"))}>CAR</th>
                  <th className="py-[1px] text-center">( TREE - W - L ) = SIZE</th>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[28px]" : (isCompact ? "w-[36px]" : "w-[40px]"))}>TAG</th>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[56px]" : (isCompact ? "w-[72px]" : "w-[80px]"))}>TOTAL</th>
                </>
              ) : (
                <>
                  <th className="py-[1px] text-center">ITEM</th>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[68px]" : "w-[96px]")}>QTY</th>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[78px]" : "w-[112px]")}>PRICE</th>
                  <th className={cn("py-[1px] text-center", isA5 ? "w-[90px]" : "w-[128px]")}>TOTAL</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {tableItems.map((item, idx) => (
              <tr key={idx} className={cn(
                "border-b-[1.2px] border-black font-extrabold",
                isCompact
                  ? (isA5 ? "text-[6.2px] h-[11.5px] leading-[10.5px]" : "text-[9.5px] h-[16px] leading-[14.5px]")
                  : (isA5 ? "text-[7.5px] h-[14px] leading-[13px]" : "text-[11px] h-[20px] leading-[18px]")
              )}>
                <td className="text-center border-r-[1.5px] border-black py-[0px] whitespace-nowrap">
                  {item.isEmpty ? '' : item.globalIndex + 1}
                </td>
                {isWood ? (
                  <>
                    <td className="text-center border-r-[1.5px] border-black py-[0px] whitespace-nowrap">
                      {!item.isEmpty ? (item.treeNo?.startsWith('M-') ? 'M' : (item.carNo || '')) : ''}
                    </td>
                    <td className={cn(
                      "text-center border-r-[1.5px] border-black py-[0px] whitespace-nowrap",
                      isCompact
                        ? (isA5 ? "text-[5.8px]" : "text-[8.5px]")
                        : (isA5 ? "text-[6.5px]" : "text-[9.5px]")
                    )}>
                      {!item.isEmpty ? (
                        <>{`( ${item.treeNo || '-'} - ${item.width || 0}" - ${item.length || 0}' ) = ${item.cft?.toFixed(4)}`}</>
                      ) : ''}
                    </td>
                    <td className={cn(
                      "text-center border-r-[1.5px] border-black py-[0px] uppercase whitespace-nowrap",
                      isCompact
                        ? (isA5 ? "text-[5.5px]" : "text-[7.5px]")
                        : (isA5 ? "text-[6px]" : "text-[8.5px]")
                    )}>
                      {!item.isEmpty ? formatTagDisplay(item.tag) : ''}
                    </td>
                    <td className="text-right pr-[8px] py-[0px] whitespace-nowrap">
                      {!item.isEmpty ? (showPaymentData ? Math.round(Number(item.total || 0)).toLocaleString() : '') : ''}
                    </td>
                  </>
                ) : (
                  <>
                    <td className={cn("pl-[4px] border-r-[1.5px] border-black text-left py-[0px] whitespace-nowrap overflow-hidden text-ellipsis", isA5 ? "max-w-[170px]" : "max-w-[250px]")}>
                      {!item.isEmpty ? <span className="uppercase">{item.name}</span> : ''}
                    </td>
                    <td className="text-center border-r-[1.5px] border-black py-[0px] uppercase whitespace-nowrap">
                      {!item.isEmpty ? `${item.quantity || 1} ${item.unit || 'PCS'}` : ''}
                    </td>
                    <td className="text-right pr-[4px] border-r-[1.5px] border-black py-[0px] whitespace-nowrap">
                      {!item.isEmpty ? (showPaymentData ? Math.round(Number(item.price || 0)).toLocaleString() : '') : ''}
                    </td>
                    <td className="text-right pr-[8px] py-[0px] whitespace-nowrap">
                      {!item.isEmpty ? (showPaymentData ? Math.round(Number(item.total || 0)).toLocaleString() : '') : ''}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      );
    };

    const renderHeader = (isCompactHeader = false, pageNum?: number, totalPgs?: number) => (
      <div className={cn(
        "flex justify-between items-start print:break-inside-avoid",
        isCompactHeader
          ? (isA5 ? "mb-[4px]" : "mb-[6px]")
          : (isA5 ? "mb-[8px]" : "mb-[12px]")
      )}>
        <div className={isA5 ? (isCompactHeader ? "w-[110px]" : "w-[126px]") : (isCompactHeader ? "w-[160px]" : "w-[180px]")}>
          {business.logo ? (
            <div className={cn(
              "flex flex-col items-center justify-center",
              isCompactHeader
                ? (isA5 ? "w-[36px] h-[36px] mb-[2px]" : "w-[48px] h-[48px] mb-[4px]")
                : (isA5 ? "w-[45px] h-[45px] mb-[5px]" : "w-[64px] h-[64px] mb-[8px]")
            )}>
              <div className="relative w-full h-full overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img 
                  src={business.logo} 
                  alt="Logo" 
                  loading="eager"
                  decoding="sync"
                  className="w-full h-full object-cover"
                  style={{
                    objectPosition: `${business.logoX ?? 50}% ${business.logoY ?? 50}%`,
                    transform: `translate(${((business.logoX ?? 50) - 50)}%, ${((business.logoY ?? 50) - 50)}%) scale(${(business.logoZoom ?? 100) / 100})`,
                    transformOrigin: 'center'
                  }}
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          ) : (
            <div className={cn(
              "border-[1.5px] border-black flex items-center justify-center text-center",
              isCompactHeader
                ? (isA5 ? "w-[36px] h-[36px] mb-[2px]" : "w-[48px] h-[48px] mb-[4px]")
                : (isA5 ? "w-[45px] h-[45px] mb-[5px]" : "w-[64px] h-[64px] mb-[8px]")
            )}>
              <span className={cn("font-black text-black flex items-center justify-center h-full w-full", isA5 ? "text-[7px]" : "text-[10px]")}>LOGO</span>
            </div>
          )}
          <div className={isCompactHeader ? (isA5 ? "mt-[8px]" : "mt-[12px]") : (isA5 ? "mt-[16px]" : "mt-[24px]")}>
            <h2 className={cn(
              "font-black uppercase tracking-wide text-black drop-shadow-sm",
              isCompactHeader ? (isA5 ? "text-[8px] mb-[1px]" : "text-[11px] mb-[2px]") : (isA5 ? "text-[9px] mb-[2px]" : "text-[13px] mb-[4px]")
            )}>INVOICE TO :-</h2>
            <div className={cn(
              "flex flex-col leading-tight text-black font-black",
              isCompactHeader ? (isA5 ? "gap-[1px] text-[6.5px]" : "gap-[2px] text-[9.5px]") : (isA5 ? "gap-[2px] text-[7.5px]" : "gap-[4px] text-[10.5px]")
            )}>
              <p className="lowercase">{invoice.customer}</p>
              {invoice.customerAddress && <p>{invoice.customerAddress}</p>}
              {invoice.customerPhone && <p>{invoice.customerPhone}</p>}
            </div>
          </div>
        </div>
        
        <div className="flex-1 flex flex-col items-center text-center">
          <h1 className={cn(
            "font-black text-black tracking-tight whitespace-nowrap",
            isCompactHeader ? (isA5 ? "text-[17px] mb-[0px]" : "text-[24px] mb-[1px]") : (isA5 ? "text-[21px] mb-[1px]" : "text-[30px] mb-[2px]")
          )}>{business.name}</h1>
          {business.address && <p className={cn("font-black text-black", isCompactHeader ? (isA5 ? "text-[7px]" : "text-[9.5px]") : (isA5 ? "text-[8px]" : "text-[11px]"))}>{business.address}</p>}
          {business.email && <p className={cn("font-extrabold text-black", isCompactHeader ? (isA5 ? "text-[7px]" : "text-[9.5px]") : (isA5 ? "text-[8px]" : "text-[11px]"))}>Email: {business.email}</p>}
          {business.phone && <p className={cn("font-extrabold text-black", isCompactHeader ? (isA5 ? "text-[7px]" : "text-[9.5px]") : (isA5 ? "text-[8px]" : "text-[11px]"))}>Mobile: {business.phone}{business.secondaryPhone ? `, ${business.secondaryPhone}` : ''}</p>}
          
          <h1 className={cn(
            "font-black tracking-[2px] uppercase text-black",
            isCompactHeader ? (isA5 ? "text-[18px] mt-[4px]" : "text-[24px] mt-[6px]") : (isA5 ? "text-[22px] mt-[8px]" : "text-[32px] mt-[12px]")
          )}>
            {isChalan ? 'CHALAN' : 'INVOICE'}
          </h1>
        </div>

        <div className={cn(
          "flex flex-col items-stretch",
          isCompactHeader
            ? (isA5 ? "mt-[12px] mb-0 w-[110px] space-y-[2px]" : "mt-[24px] mb-0 w-[160px] space-y-[3px]")
            : (isA5 ? "mt-[20px] mb-0 w-[126px] space-y-[3px]" : "mt-[40px] mb-0 w-[180px] space-y-[4px]")
        )}>
          <div className={cn(
            "flex justify-center",
            isCompactHeader
              ? (isA5 ? "mt-[-12px] mb-[12px] w-[32px] h-[32px] ml-[70px]" : "mt-[-24px] mb-[18px] w-[45px] h-[45px] ml-[105px]")
              : (isA5 ? "mt-[-20px] mb-[20px] w-[40px] h-[40px] ml-[81px]" : "mt-[-40px] mb-[30px] w-[60px] h-[60px] ml-[115px]")
          )}>
            <QRCode 
              value={getDisplayInvoiceId(invoice.id)} 
              size={isCompactHeader ? (isA5 ? 32 : 45) : (isA5 ? 40 : 55)}
              style={{ height: "auto", maxWidth: "100%", width: isCompactHeader ? (isA5 ? "32px" : "45px") : (isA5 ? "40px" : "55px") }}
              viewBox={`0 0 256 256`}
            />
          </div>
          <div className={cn("border-[1.5px] border-black bg-black text-white rounded-lg flex items-center justify-center text-center", isA5 ? "px-[5px] py-[1px]" : "px-[8px] py-[2px]")}>
            <span className={cn("font-extrabold", isA5 ? "text-[6.5px]" : "text-[9px]")}>{isChalan ? 'Chalan No' : 'Invoice No'}: {getDisplayInvoiceId(invoice.id)}</span>
          </div>
          <div className={cn("border-[1.5px] border-black bg-black text-white rounded-lg flex items-center justify-center text-center", isA5 ? "px-[5px] py-[1px]" : "px-[8px] py-[2px]")}>
            <span className={cn("font-extrabold", isA5 ? "text-[6.5px]" : "text-[9px]")}>{isChalan ? 'Chalan Date' : 'Invoice Date'}: {formatDate(isChalan ? new Date().toISOString() : invoice.date)}</span>
          </div>
          {pageNum && totalPgs && totalPgs > 1 && (
            <div className={cn("border-[1.5px] border-black bg-black text-white font-black rounded-lg flex items-center justify-center text-center", isA5 ? "px-[5px] py-[1px]" : "px-[8px] py-[2px]")}>
              <span className={cn("font-black uppercase", isA5 ? "text-[6.5px]" : "text-[9px]")}>Page {pageNum} of {totalPgs}</span>
            </div>
          )}
          {(invoice.deliveryDate || invoice.delivery_date) && !isWood && (
            <div className={cn("border-[1.5px] border-black bg-black text-white rounded-lg flex items-center justify-center text-center", isA5 ? "px-[5px] py-[1px]" : "px-[8px] py-[2px]")}>
              <span className={cn("font-extrabold", isA5 ? "text-[6.5px]" : "text-[9px]")}>Delivery Date: {formatDate(invoice.deliveryDate || invoice.delivery_date)}</span>
            </div>
          )}
        </div>
      </div>
    );

    const renderSignatures = (isCompact = false) => (
      <>
        <div className={cn(
          "mt-auto flex justify-between items-end print:break-inside-avoid",
          isCompact
            ? (isA5 ? "px-[24px] pb-[1px] pt-[4px]" : "px-[36px] pb-[2px] pt-[8px]")
            : (isA5 ? "px-[32px] pb-[2px] pt-[8px]" : "px-[48px] pb-[4px] pt-[12px]")
        )}>
          <div className={cn("text-center", isA5 ? "w-[135px]" : "w-[192px]")}>
            <div className={cn("border-black shrink-0", isA5 ? "border-t-[1.5px] mb-[2px]" : "border-t-[2px] mb-[4px]")}></div>
            <p className={cn("font-black tracking-wide", isA5 ? "text-[6.5px]" : "text-[9px]")}>CUSTOMER SIGNATURE</p>
          </div>
          
          <div className={cn("text-center", isA5 ? "w-[135px]" : "w-[192px]")}>
            <div className={cn("border-black shrink-0", isA5 ? "border-t-[1.5px] mb-[2px]" : "border-t-[2px] mb-[4px]")}></div>
            <p className={cn("font-black tracking-wide", isA5 ? "text-[6.5px]" : "text-[9px]")}>AUTHORIZED SIGNATURE</p>
          </div>
        </div>
        
        <div className={cn(
          "text-center font-black tracking-wide print:break-inside-avoid",
          isCompact
            ? (isA5 ? "mt-[1px] text-[6px] pb-[1px]" : "mt-[2px] text-[8.5px] pb-[2px]")
            : (isA5 ? "mt-[2px] text-[7px] pb-[2px]" : "mt-[4px] text-[10px] pb-[4px]")
        )}>
          Just wanted to say thank you for your purchase. We&apos;re so lucky to have customers like you!
        </div>
      </>
    );

    // ==========================================
    // WOOD INVOICE GENERATOR WITH MULTI-PAGE LOGIC
    // ==========================================
    if (isWood) {
      interface WoodPageConfig {
        pageIndex: number;
        totalPages: number;
        leftTableItems: any[];
        rightTableItems: any[];
        isCompact: boolean;
        showTotalSum: boolean;
      }

      const woodPages: WoodPageConfig[] = [];
      const totalWoodItems = items.length;

      if (totalWoodItems <= 70) {
        // 1 Page Mode:
        // <= 60: default comfortable spacing (up to 30 rows per column)
        // 61 to 70: adjust spacing and layout (compact rows, compact header/due) to fit all items on ONE page!
        const isCompact = totalWoodItems > 60;
        const half = Math.ceil(totalWoodItems / 2);
        const leftReal = items.slice(0, half).map((item: any, idx: number) => ({ ...item, globalIndex: idx }));
        const rightReal = items.slice(half).map((item: any, idx: number) => ({ ...item, globalIndex: half + idx }));
        const maxRows = Math.max(leftReal.length, rightReal.length);
        const leftTable = [
          ...leftReal,
          ...Array(Math.max(0, maxRows - leftReal.length)).fill({ isEmpty: true })
        ];
        const rightTable = [
          ...rightReal,
          ...Array(Math.max(0, maxRows - rightReal.length)).fill({ isEmpty: true })
        ];

        woodPages.push({
          pageIndex: 0,
          totalPages: 1,
          leftTableItems: leftTable,
          rightTableItems: rightTable,
          isCompact,
          showTotalSum: true,
        });
      } else {
        // Exceeds 70 items:
        // Place 60 items on first page (30 in left table, 30 in right table).
        // Transfer remaining items to second page (and subsequent if needed), including total sum on the second page!
        const remainingTotal = totalWoodItems - 60;
        const additionalPages = remainingTotal <= 70 ? 1 : Math.ceil(remainingTotal / 60);
        const totalPages = 1 + additionalPages;

        // Page 1: exactly 60 items
        const p1Items = items.slice(0, 60);
        const p1Left = p1Items.slice(0, 30).map((it: any, idx: number) => ({ ...it, globalIndex: idx }));
        const p1Right = p1Items.slice(30, 60).map((it: any, idx: number) => ({ ...it, globalIndex: 30 + idx }));
        woodPages.push({
          pageIndex: 0,
          totalPages,
          leftTableItems: p1Left,
          rightTableItems: p1Right,
          isCompact: false, // Default 60-item spacing
          showTotalSum: false, // Total sum transferred to second page!
        });

        // Subsequent pages (Page 2 onwards):
        let cursor = 60;
        for (let p = 1; p < totalPages; p++) {
          const isFinalPage = p === totalPages - 1;
          const pageItemsRaw = isFinalPage
            ? items.slice(cursor)
            : items.slice(cursor, cursor + 60);

          const pageCount = pageItemsRaw.length;
          const startNum = cursor + 1;
          cursor += pageCount;

          const isCompact = pageCount > 60 && pageCount <= 70;
          const half = Math.ceil(pageCount / 2);
          const pLeft = pageItemsRaw.slice(0, half).map((it: any, idx: number) => ({
            ...it,
            globalIndex: startNum - 1 + idx,
          }));
          const pRight = pageItemsRaw.slice(half).map((it: any, idx: number) => ({
            ...it,
            globalIndex: startNum - 1 + half + idx,
          }));

          const maxRows = Math.max(pLeft.length, pRight.length);
          const leftTable = [
            ...pLeft,
            ...Array(Math.max(0, maxRows - pLeft.length)).fill({ isEmpty: true }),
          ];
          const rightTable = [
            ...pRight,
            ...Array(Math.max(0, maxRows - pRight.length)).fill({ isEmpty: true }),
          ];

          woodPages.push({
            pageIndex: p,
            totalPages,
            leftTableItems: leftTable,
            rightTableItems: rightTable,
            isCompact,
            showTotalSum: isFinalPage, // Total sum is on the second (final) page!
          });
        }
      }

      return (
        <div className="flex flex-col gap-6 print:gap-0">
          {woodPages.map((pageCfg, pageIdx) => {
            const isLastPage = pageIdx === woodPages.length - 1;
            return (
              <div
                key={pageIdx}
                className={cn(
                  "bg-white text-black font-sans mx-auto flex flex-col relative shadow-sm print:shadow-none print:m-0",
                  isA5 
                    ? (pageCfg.isCompact ? "w-[148mm] h-[210mm] p-[4.5mm] print:p-[4.5mm]" : "w-[148mm] h-[210mm] p-[7mm] print:p-[7mm]") 
                    : (pageCfg.isCompact ? "w-[210mm] h-[297mm] p-[6.5mm] print:p-[6.5mm]" : "w-[210mm] h-[297mm] p-[10mm] print:p-[10mm]"),
                  !isLastPage && "break-after-page print:break-after-page mb-6 print:mb-0"
                )}
                style={!isLastPage ? { breakAfter: 'page', pageBreakAfter: 'always' } : undefined}
              >
                {/* Header */}
                {renderHeader(pageCfg.isCompact, pageCfg.pageIndex + 1, pageCfg.totalPages)}

                {/* Table Section */}
                <div className={cn(
                  "flex flex-1 min-h-0 print:break-inside-avoid",
                  isA5 ? "gap-[4px]" : "gap-[6px]"
                )}>
                  {/* Left Table & Left Dues (if showTotalSum) */}
                  <div className="flex-1 flex flex-col h-full rounded-sm">
                    {renderTable(pageCfg.leftTableItems, pageCfg.isCompact)}
                    {pageCfg.showTotalSum && (
                      <div className={cn(
                        "block w-[55%] self-center",
                        pageCfg.isCompact
                          ? (isA5 ? "mt-[4px] pb-[1px]" : "mt-[6px] pb-[2px]")
                          : (isA5 ? "mt-[8px] pb-[2px]" : "mt-[12px] pb-[4px]")
                      )}>
                        <DueSummaryHeader label="PREV DUE:" value={showPaymentData ? Math.round(invoice.oldDue || 0).toLocaleString() : ''} isCompactMode={pageCfg.isCompact} />
                        <DueSummaryHeader label="CURR DUE:" value={showPaymentData ? Math.round(invoice.due || 0).toLocaleString() : ''} isLast={true} isCompactMode={pageCfg.isCompact} />
                        <DueSummaryHeader label="TOTAL DUE:" value={showPaymentData ? Math.round((invoice.oldDue || 0) + (invoice.due || 0)).toLocaleString() : ''} isCompactMode={pageCfg.isCompact} />
                      </div>
                    )}
                  </div>
                  
                  {/* Right Table & Right Dues (if showTotalSum) */}
                  <div className="flex-1 flex flex-col h-full rounded-sm">
                    {renderTable(pageCfg.rightTableItems, pageCfg.isCompact)}
                    {pageCfg.showTotalSum && (
                      <div className={cn(
                        "block w-full self-end",
                        pageCfg.isCompact
                          ? (isA5 ? "mt-[4px]" : "mt-[6px]")
                          : (isA5 ? "mt-[8px]" : "mt-[12px]")
                      )}>
                        <DueSummaryHeader label="TOTAL CFT:" value={items.reduce((sum: number, it: any) => sum + (Number(it.cft) || 0), 0).toFixed(4)} isCompactMode={pageCfg.isCompact} />
                        <DueSummaryHeader label="Subtotal:" value={showPaymentData ? Math.round(itemsSubtotal || 0).toLocaleString() : ''} isCompactMode={pageCfg.isCompact} />
                        {invoice.discount > 0 && (
                          <DueSummaryHeader label={`Discount ${invoice.discountType === 'percent' ? `(${invoice.discount}%)` : ''}:`} value={showPaymentData ? `-${Math.round(discountAmount || 0).toLocaleString()}` : ''} isCompactMode={pageCfg.isCompact} />
                        )}
                        {invoice.deliveryCharge > 0 && (
                          <DueSummaryHeader label="Delivery Charge:" value={showPaymentData ? Math.round(invoice.deliveryCharge || 0).toLocaleString() : ''} isCompactMode={pageCfg.isCompact} />
                        )}
                        <DueSummaryHeader label="TOTAL:" value={showPaymentData ? Math.round(totalOrderAmount || 0).toLocaleString() : ''} isCompactMode={pageCfg.isCompact} />
                        {invoice.payments && invoice.payments.length > 0 ? (
                          invoice.payments.map((p: any, i: number) => (
                            <DueSummaryHeader key={i} label={`Payment On ${formatDate(p.date)} (${capitalizeMethod(p.method)}) :`} value={showPaymentData ? Math.round(p.amount || 0).toLocaleString() : ''} labelClass={cn("normal-case text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} valueClass={cn("text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} isCompactMode={pageCfg.isCompact} />
                          ))
                        ) : (invoice.paid || 0) > 0 ? (
                            <DueSummaryHeader label={`Payment On ${formatDate(invoice.date)} (${capitalizeMethod(invoice.paymentMethod)}) :`} value={showPaymentData ? Math.round(invoice.paid || 0).toLocaleString() : ''} labelClass={cn("normal-case text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} valueClass={cn("text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} isCompactMode={pageCfg.isCompact} />
                        ) : null}
                        <DueSummaryHeader label="AMOUNT DUE:" value={showPaymentData ? Math.round(invoice.due || 0).toLocaleString() : ''} isLast={invoice.due === 0} labelClass="text-rose-700" valueClass="text-rose-700" isCompactMode={pageCfg.isCompact} />
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Section: If NOT showing total sum on this page (Page 1 of multi-page) */}
                {!pageCfg.showTotalSum ? (
                  <div className={cn(
                    "mt-auto flex flex-col justify-end print:break-inside-avoid",
                    isA5 ? "pt-[4px]" : "pt-[8px]"
                  )}>
                    <div className={cn(
                      "border-t-2 border-b-2 border-black flex items-center justify-between",
                      isA5 ? "py-[3px] px-[6px]" : "py-[5px] px-[10px]"
                    )}>
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "font-black uppercase bg-black text-white rounded px-2 py-0.5",
                          isA5 ? "text-[7px]" : "text-[10px]"
                        )}>
                          PAGE {pageCfg.pageIndex + 1} OF {pageCfg.totalPages}
                        </span>
                        <span className={cn(
                          "font-extrabold text-black",
                          isA5 ? "text-[7px]" : "text-[10px]"
                        )}>
                          Items 1 to 60 shown
                        </span>
                      </div>
                      <div className={cn(
                        "font-black text-black uppercase tracking-wider flex items-center gap-1.5",
                        isA5 ? "text-[7.5px]" : "text-[10.5px]"
                      )}>
                        <span>Continued on Page 2 for remaining items &amp; total sum</span>
                        <span className="text-sm font-bold">&rarr;</span>
                      </div>
                    </div>
                    <p className={cn(
                      "text-center text-slate-600 font-bold tracking-tight",
                      isA5 ? "mt-[3px] text-[6.5px]" : "mt-[4px] text-[9px]"
                    )}>
                      * Please see Page 2 for overall Total CFT, Grand Total, Amount Due, and authorized signatures.
                    </p>
                  </div>
                ) : (
                  renderSignatures(pageCfg.isCompact)
                )}
              </div>
            );
          })}
        </div>
      );
    }

    // ==========================================
    // FURNITURE INVOICE RENDERING (SINGLE TABLE)
    // ==========================================
    return (
      <div className={cn(
        "bg-white text-black font-sans mx-auto flex flex-col relative shadow-sm print:shadow-none print:m-0",
        isA5 
          ? "w-[148mm] h-[210mm] p-[7mm] print:p-[7mm]" 
          : "w-[210mm] h-[297mm] p-[10mm] print:p-[10mm]"
      )}>
        {/* Header Block */}
        {renderHeader(false)}

        {/* Table Section */}
        <div className="flex flex-col flex-1 min-h-0 print:break-inside-avoid">
          {renderTable([
            ...items.map((item: any, idx: number) => ({ ...item, globalIndex: idx }))
          ])}
          <div className={cn("flex justify-between w-full print:break-inside-avoid", isA5 ? "mt-[10px] gap-[20px]" : "mt-[16px] gap-[32px]")}>
            {/* Left Side: PREV DUE, CURR DUE, TOTAL DUE */}
            <div className="flex-1 flex flex-col items-center pt-[2px]">
              <div className={cn("w-[50%]", isA5 ? "pb-[2px]" : "pb-[4px]")}>
                <DueSummaryHeader label="PREV DUE:" value={showPaymentData ? Math.round(invoice.oldDue || 0).toLocaleString() : ''} />
                <DueSummaryHeader label="CURR DUE:" value={showPaymentData ? Math.round(invoice.due || 0).toLocaleString() : ''} isLast={true} />
                <DueSummaryHeader label="TOTAL DUE:" value={showPaymentData ? Math.round((invoice.oldDue || 0) + (invoice.due || 0)).toLocaleString() : ''} />
              </div>
            </div>

            {/* Right Side: Totals and Payments */}
            <div className="flex-1 flex flex-col">
              <DueSummaryHeader label="Subtotal:" value={showPaymentData ? Math.round(itemsSubtotal || 0).toLocaleString() : ''} />
              {invoice.discount > 0 && (
                <DueSummaryHeader label={`Discount ${invoice.discountType === 'percent' ? `(${invoice.discount}%)` : ''}:`} value={showPaymentData ? `-${Math.round(discountAmount || 0).toLocaleString()}` : ''} />
              )}
              {invoice.deliveryCharge > 0 && (
                <DueSummaryHeader label="Delivery Charge:" value={showPaymentData ? Math.round(invoice.deliveryCharge || 0).toLocaleString() : ''} />
              )}
              <DueSummaryHeader label="TOTAL:" value={showPaymentData ? Math.round(totalOrderAmount || 0).toLocaleString() : ''} />
              
              {invoice.payments && invoice.payments.length > 0 ? (
                invoice.payments.map((p: any, i: number) => (
                  <DueSummaryHeader key={i} label={`Payment On ${formatDate(p.date)} (${capitalizeMethod(p.method)}) :`} value={showPaymentData ? Math.round(p.amount || 0).toLocaleString() : ''} labelClass={cn("normal-case text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} valueClass={cn("text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} />
                ))
              ) : (invoice.paid || 0) > 0 ? (
                  <DueSummaryHeader label={`Payment On ${formatDate(invoice.date)} (${capitalizeMethod(invoice.paymentMethod)}) :`} value={showPaymentData ? Math.round(invoice.paid || 0).toLocaleString() : ''} labelClass={cn("normal-case text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} valueClass={cn("text-emerald-700 font-extrabold", isA5 ? "text-[7px]" : "text-[10px]")} />
              ) : null}
              <DueSummaryHeader label="AMOUNT DUE:" value={showPaymentData ? Math.round(invoice.due || 0).toLocaleString() : ''} isLast={invoice.due === 0} labelClass="text-rose-700" valueClass="text-rose-700" />
            </div>
          </div>
        </div>
        
        {/* Signatures */}
        {renderSignatures(false)}
      </div>
    );
  }

  return (
    <div className={cn(
      "bg-white text-black font-sans mx-auto flex flex-col shadow-sm print:shadow-none relative print:overflow-visible",
      isA5 && "w-[148mm] min-h-[210mm] h-auto p-[15mm]"
    )}>
      <div className="flex justify-between items-start mb-[32px] print:break-inside-avoid">
        <div className="space-y-[16px]">
          <div className="flex flex-col">
            {business.logo ? (
                <div className="relative w-[256px] h-[128px] overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img 
                    src={business.logo} 
                    alt="Logo" 
                    className="w-full h-full object-cover"
                    style={{
                      objectPosition: `${business.logoX ?? 50}% ${business.logoY ?? 50}%`,
                      transform: `translate(${((business.logoX ?? 50) - 50)}%, ${((business.logoY ?? 50) - 50)}%) scale(${(business.logoZoom ?? 100) / 100})`,
                      transformOrigin: 'center'
                    }}
                    referrerPolicy="no-referrer"
                  />
                </div>
            ) : (
              <span className="text-[24px] font-black text-black tracking-tight uppercase">YOUR LOGO</span>
            )}
          </div>
          <div className="pt-[16px] space-y-[4px]">
            <p className="text-[14px] font-bold text-black">{isChalan ? 'Chalan' : 'Invoice'} Number: {getDisplayInvoiceId(invoice.id)}</p>
            {(invoice.deliveryDate || invoice.delivery_date) && !isWood && (
              <p className="text-[14px] font-bold text-black">Delivery Date: {formatDate(invoice.deliveryDate || invoice.delivery_date)}</p>
            )}
          </div>
        </div>
        <div className="text-right space-y-[8px]">
          <h1 className="text-[36px] font-black text-black tracking-tight uppercase mb-[8px]">{isChalan ? 'CHALAN' : 'INVOICE'}</h1>
          <div className="bg-black text-white px-[12px] py-[6px] rounded-sm inline-block w-fit text-center">
             <span className="text-[14px] font-bold">{isChalan ? 'Chalan' : 'Invoice'} Date: {formatDate(isChalan ? new Date().toISOString() : invoice.date)}</span>
          </div>
        </div>
      </div>

      {/* Info Section */}
      <div className="grid grid-cols-2 gap-[32px] mb-[32px] print:break-inside-avoid">
        <div className="space-y-[4px]">
          <h3 className="text-[14px] font-bold text-black mb-[8px]">{isChalan ? 'Ship To' : 'Invoice To'}:</h3>
          <p className="text-[14px] font-black text-black">{invoice.customer}</p>
          <p className="text-[14px] text-black">{invoice.customerAddress}</p>
          <p className="text-[14px] text-black font-bold">{invoice.customerPhone}</p>
          {(invoice.deliveryDate || invoice.delivery_date) && !isWood && (
            <p className="text-[14px] text-black font-bold">Delivery Date: {formatDate(invoice.deliveryDate || invoice.delivery_date)}</p>
          )}
        </div>
        <div className="text-right space-y-[2px]">
          {business.name && <p className="text-[24px] font-black text-black">{business.name}</p>}
          {business.address && <p className="text-[14px] text-black">{business.address}</p>}
          {business.email && <p className="text-[14px] text-black">Email: {business.email}</p>}
          {business.phone && <p className="text-[14px] font-bold text-black">Mobile: {business.phone}{business.secondaryPhone ? `, ${business.secondaryPhone}` : ''}</p>}
        </div>
      </div>

      {/* Table Section */}
      <div className="flex-1">
        <table className="w-full border-collapse border-[1.5px] border-black text-black">
          <thead>
            <tr className="border-y-[1.5px] border-black text-[12px] uppercase font-bold text-black border-collapse">
              <th className="px-[16px] py-[10px] text-center border-r-[1.5px] border-black w-[48px]">NO</th>
              {isWood ? (
                <>
                  <th className="px-[8px] py-[10px] text-left border-r-[1.5px] border-black w-[64px] uppercase">CAR</th>
                  <th className="px-[16px] py-[10px] text-left border-r-[1.5px] border-black uppercase">( TREE - W - L ) = SIZE</th>
                  <th className="px-[12px] py-[10px] text-center border-r-[1.5px] border-black w-[80px] uppercase">TAG</th>
                  <th className="px-[16px] py-[10px] text-right uppercase">TOTAL</th>
                </>
              ) : (
                <>
                  <th className="px-[16px] py-[10px] text-left border-r-[1.5px] border-black">ITEM</th>
                  <th className="px-[16px] py-[10px] text-center border-r-[1.5px] border-black w-[96px]">QTY</th>
                  <th className="px-[16px] py-[10px] text-right border-r-[1.5px] border-black uppercase w-[112px]">PRICE</th>
                  <th className="px-[16px] py-[10px] text-right uppercase w-[128px]">TOTAL</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {items.map((item: any, idx: number) => (
              <tr key={`item-${idx}`} className="text-[14px] border-x border-slate-200 break-inside-avoid text-black font-medium">
                <td className="px-[16px] py-[8px] text-center border border-slate-200 font-bold">{idx + 1}</td>
                {isWood ? (
                  <>
                    <td className="px-[8px] py-[8px] border border-slate-200 text-[12px] font-bold uppercase">{item.treeNo?.startsWith('M-') ? 'M' : (item.carNo || '-')}</td>
                    <td className="px-[16px] py-[8px] border border-slate-200">
                      <span className="text-black font-medium tracking-tight">( {item.treeNo || '-'} - {item.width || 0}&quot; - {item.length || 0}&apos; ) = </span>
                      <span className="font-bold text-black">{item.cft?.toFixed(4)}</span>
                    </td>
                    <td className="px-[12px] py-[8px] border border-slate-200 text-center text-[12px] font-bold uppercase">
                      {item.tag || '-'}
                    </td>
                    <td className="px-[16px] py-[8px] text-right border border-slate-200 font-bold">
                      {Number(item.total || 0).toLocaleString()}
                    </td>
                  </>
                ) : (
                  <>
                    <td className="px-[16px] py-[8px] border border-slate-200">
                      <p className="font-bold uppercase">{item.name}</p>
                      {item.description && <p className="text-[12px] text-black">{item.description}</p>}
                    </td>
                    <td className="px-[16px] py-[8px] text-center border border-slate-200 font-bold uppercase">
                      {item.quantity || 1} {item.unit || 'PCS'}
                    </td>
                    <td className="px-[16px] py-[8px] text-right border border-slate-200 font-bold">
                      {Number(item.price || 0).toLocaleString()}
                    </td>
                    <td className="px-[16px] py-[8px] text-right border border-slate-200 font-bold">
                      {Number(item.total || 0).toLocaleString()}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals Section */}
        <div className="mt-[24px] flex flex-col items-end space-y-[4px] print:break-inside-avoid text-black">
          <div className="flex justify-between w-[350px] text-[13px]">
            <span className="font-bold">Subtotal:</span>
            <span className="font-bold">{showPaymentData ? `${Math.round(itemsSubtotal || 0).toLocaleString()} BDT` : ''}</span>
          </div>
          {invoice.discount > 0 && (
            <div className="flex justify-between w-[350px] text-[13px]">
              <span className="font-bold">Discount {invoice.discountType === 'percent' ? `(${invoice.discount}%)` : ''}:</span>
              <span className="font-bold">{showPaymentData ? `-${Math.round(discountAmount || 0).toLocaleString()} BDT` : ''}</span>
            </div>
          )}
          {invoice.deliveryCharge > 0 && (
            <div className="flex justify-between w-[350px] text-[13px]">
              <span className="font-bold">Delivery Charge:</span>
              <span className="font-bold">{showPaymentData ? `${Math.round(invoice.deliveryCharge || 0).toLocaleString()} BDT` : ''}</span>
            </div>
          )}
          <div className="flex justify-between w-[350px] text-[13px] border-t border-black pt-[4px]">
            <span className="font-bold uppercase tracking-tight text-[14px]">Total:</span>
            <span className="font-bold text-[14px]">{showPaymentData ? `${Math.round(totalOrderAmount || 0).toLocaleString()} BDT` : ''}</span>
          </div>
          
          {invoice.payments && invoice.payments.length > 0 ? (
            invoice.payments.map((p: any, i: number) => (
              <div key={`payment-${i}`} className="flex justify-between w-[350px] text-[13px] text-emerald-700 print:text-emerald-700 font-bold border-t border-black pt-[4px]">
                <span className="text-black flex-1 text-left">Payment On {formatDate(p.date)} ({capitalizeMethod(p.method)}) :</span>
                <span className="shrink-0 text-right">{showPaymentData ? `${Math.round(p.amount || 0).toLocaleString()} BDT` : ''}</span>
              </div>
            ))
          ) : (invoice.paid || 0) > 0 && (
            <div className="flex justify-between w-[350px] text-[12px] text-emerald-700 print:text-emerald-700 font-bold border-t border-black pt-[4px]">
              <span className="text-black flex-1 text-left">Payment On {formatDate(invoice.date)} ({capitalizeMethod(invoice.paymentMethod)}) :</span>
              <span className="shrink-0 text-right">{showPaymentData ? `${Math.round(invoice.paid || 0).toLocaleString()} BDT` : ''}</span>
            </div>
          )}
          
          <div className="flex justify-between w-[350px] text-[13px] pt-[4px] border-t border-black">
            <span className="font-black text-rose-700 print:text-rose-700 uppercase">AMOUNT DUE:</span>
            <span className="font-black text-rose-700 print:text-rose-700">
              {showPaymentData ? `${Math.round(invoice.due || 0).toLocaleString()} BDT` : ''}
            </span>
          </div>
        </div>

        {/* Due Summary Table */}
        <div className="mt-[24px] w-[190px] text-[12px]">
          <div className="flex justify-between py-[4px] border-b border-slate-200">
            <span className="text-black uppercase font-medium">Prev Due:</span>
            <span className="font-bold text-black">{showPaymentData ? Math.round(invoice.oldDue || 0).toLocaleString() : ''}</span>
          </div>
          <div className="flex justify-between py-[4px] border-b border-slate-200">
            <span className="text-black uppercase font-medium">Curr Due:</span>
            <span className="font-bold text-black">{showPaymentData ? Math.round(invoice.due || 0).toLocaleString() : ''}</span>
          </div>
          <div className="flex justify-between py-[4px] border-t border-black">
            <span className="text-black uppercase font-bold">Total Due:</span>
            <span className="font-bold text-black">{showPaymentData ? Math.round((invoice.oldDue || 0) + (invoice.due || 0)).toLocaleString() : ''}</span>
          </div>
        </div>
      </div>

        {/* Footer Section */}
      <div className="mt-auto print:break-inside-avoid border-t border-slate-100 pt-[32px]">
        <div className="flex justify-between items-end mb-[96px]">
          <div className="text-center">
            <div className="w-[256px] border-b border-black mb-[8px]"></div>
            <p className="text-[12px] font-bold text-black uppercase">Customer Signature</p>
          </div>
          <div className="text-center">
            <div className="w-[256px] border-b border-black mb-[8px]"></div>
            <p className="text-[12px] font-bold text-black uppercase">Authorized Signature</p>
          </div>
        </div>
        <div className="text-center">
          <p className="text-[11px] font-bold text-black">
            Just wanted to say thank you for your purchase. We&apos;re so lucky to have customers like you!
          </p>
        </div>
      </div>
    </div>
  )
}

export default React.memo(InvoicePrint)

