import { useState } from "react";
import { ChevronDown, Lock, LogOut, User } from "@/components/icones";
import { PinManagerDialog } from "@/features/pin-access/PinManagerDialog";
import { useAuth } from "@/contexts/AuthContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TemaMenu } from "./TemaSeletor";

export function UserSelector() {
  const { currentUser, isAdmin, signOut } = useAuth();
  const [pinsOpen, setPinsOpen] = useState(false);

  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={currentUser ? `Perfil: ${currentUser.name}` : "Selecionar usuário"} className="flex h-9 items-center gap-1 rounded-md border border-transparent px-1.5 transition-colors hover:border-border/50 hover:bg-secondary/50 sm:gap-2 sm:px-2">
        {currentUser ? (
          currentUser.photoUrl ? (
            <img src={currentUser.photoUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
          ) : (
            <div className="grid h-7 w-7 place-items-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: currentUser.color }}>
              {currentUser.initials}
            </div>
          )
        ) : (
          <div className="grid h-7 w-7 place-items-center rounded-full bg-muted text-muted-foreground">
            <User className="h-4 w-4" />
          </div>
        )}
        <span className="hidden text-xs font-semibold lg:inline" style={{ color: currentUser?.color }}>
          {currentUser?.name ?? "Selecionar usuário"}
        </span>
        <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground sm:block" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-52">
        {currentUser && <div className="px-2 py-1.5 text-xs text-muted-foreground">Conectado como <strong>{currentUser.name}</strong></div>}
        {isAdmin && (
          <DropdownMenuItem className="flex cursor-pointer items-center gap-2" onClick={() => setPinsOpen(true)}>
            <Lock className="h-4 w-4" /> PINs da equipe
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <TemaMenu />
        {currentUser && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="flex cursor-pointer items-center gap-2 text-muted-foreground" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" />
              Sair
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    {isAdmin && <PinManagerDialog open={pinsOpen} onOpenChange={setPinsOpen} />}
    </>
  );
}
