import * as React from 'react'
import * as TabsPrimitive from '@radix-ui/react-tabs'
import { PiezaVidrio } from '@/components/ui/pieza-vidrio'
import { useIndicador } from '@/hooks/useIndicador'
import { cn } from '@/lib/utils'

const Tabs = TabsPrimitive.Root

/** Control segmentado de Apple: pista gris y una pieza de vidrio que se desliza a la pestaña activa. */
const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, ref) => {
  const interno = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => interno.current as HTMLDivElement)
  const pos = useIndicador(interno, '[role="tab"][data-state="active"]')
  return (
    <TabsPrimitive.List
      ref={interno}
      className={cn(
        'relative inline-flex h-9 items-center justify-center rounded-[10px] bg-gris-900/[0.06] p-[3px] text-gris-500',
        className
      )}
      {...props}
    >
      <PiezaVidrio pos={pos} />
      {children}
    </TabsPrimitive.List>
  )
})
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] px-3 py-1 text-[13px] font-medium transition-colors duration-300 hover:text-gris-800 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 data-[state=active]:text-gris-900',
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} className={cn('mt-3 focus-visible:outline-none', className)} {...props} />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export { Tabs, TabsList, TabsTrigger, TabsContent }
