import React from "react";
import { noticesEnabled } from "@/features/notices/model";
import { useLocation } from "react-router-dom";
import { NavLink } from "@/components/NavLink";
import { Settings, LayoutDashboard, Box, MessageSquare, FileUp, LucideIcon, BarChart3, Target, Globe2, ShieldCheck, Landmark, CalendarDays } from "@/components/icones";
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarHeader, SidebarFooter, useSidebar } from "@/components/ui/sidebar";

interface NavItem {
  title: string;
  icon: LucideIcon;
  href: string;
}

const navigationItems: NavItem[] = [
  { title: "Painel AC", icon: LayoutDashboard, href: "/" },
  { title: "Universo Ramos", icon: Globe2, href: "/universo-ramos" },
  { title: "Dashboard", icon: BarChart3, href: "/dashboard" },
  { title: "Tarefas", icon: Box, href: "/jackbox-unificado" },
  { title: "Central de Entregas", icon: Target, href: "/central-entregas" },
  { title: "Auditorias", icon: ShieldCheck, href: "/auditorias" },
  { title: "Tesouro", icon: Landmark, href: "/tesouro" },
  ...(noticesEnabled ? [{ title: "Avisos e Lembretes", icon: CalendarDays, href: "/avisos" }] : []),
  { title: "Comentários", icon: MessageSquare, href: "/comentarios" },
  { title: "Relatórios PDF", icon: FileUp, href: "/relatorios-pdf" },
];

const configItems: NavItem[] = [
  { title: "Configurar", icon: Settings, href: "/config" },
];


export function AppSidebar() {
  const location = useLocation();
  const { state, setOpen, setOpenMobile } = useSidebar();
  const isCollapsed = state === "collapsed";
  const closeMenu = () => { setOpen(false); setOpenMobile(false); };

  const isActiveRoute = (href: string) => {
    if (href === "/") return location.pathname === "/";
    return location.pathname.startsWith(href);
  };

  return (
    <Sidebar collapsible="offcanvas" className="border-r border-sidebar-border bg-sidebar/95 backdrop-blur-xl">
      <SidebarHeader className="border-b border-sidebar-border">
        <div className="flex flex-col items-start gap-2 px-2 py-2.5">
          <img src="/ramos/marca/ramos-logo-horizontal.svg" alt="Ramos Engenharia" className="marca-lateral marca-lateral--dia" width={71} height={22} />
          <img src="/ramos/marca/ramos-logo-horizontal-negativo.svg" alt="Ramos Engenharia" className="marca-lateral marca-lateral--noite" width={71} height={22} />
          {!isCollapsed && (
            <div className="overflow-hidden">
              <h1 className="text-sm font-bold text-foreground tracking-tight leading-none truncate">
                Painel de Indicadores
              </h1>
              <p className="text-[10px] text-muted-foreground mt-0.5">Painel AC</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-widest text-muted-foreground/60">Navegação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navigationItems.map((item) => {
                const Icon = item.icon;
                const active = isActiveRoute(item.href);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <NavLink to={item.href} onClick={closeMenu} className={active ? 'relative' : ''}>
                        {active && (
                          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-primary" />
                        )}
                        <Icon className="w-4 h-4" />
                        <span>{item.title}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] uppercase tracking-widest text-muted-foreground/60">Sistema</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {configItems.map((item) => {
                const Icon = item.icon;
                const active = isActiveRoute(item.href);
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                      <NavLink to={item.href} onClick={closeMenu} className={active ? 'relative' : ''}>
                        {active && (
                          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 rounded-r-full bg-primary" />
                        )}
                        <Icon className="w-4 h-4" />
                        <span>{item.title}</span>
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <div className="px-2 py-2">
          {!isCollapsed && (
            <p className="text-[10px] text-muted-foreground/40 text-center">
              © 2024 Painel AC
            </p>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
