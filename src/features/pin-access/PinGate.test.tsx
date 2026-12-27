import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PinGate } from './PinGate';

const rpc = vi.hoisted(() => vi.fn(async (_name: string, args: { p_collaborator: string }) => ({
  data: { can_create: args.p_collaborator === 'new' }, error: null,
})));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({
  currentUser: null, loading: false, signIn: vi.fn(),
  loginProfiles: [
    { id: 'ready', name: 'Com PIN', color: '#123456', initials: 'CP' },
    { id: 'new', name: 'Sem PIN', color: '#123456', initials: 'SP' },
  ],
}) }));

describe('PinGate', () => {
  it('só oferece primeiro acesso ao perfil com matrícula pendente', async () => {
    render(<PinGate><div>Área privada</div></PinGate>);
    fireEvent.click(screen.getByRole('radio', { name: 'Com PIN' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('radar_team_pin_enrollment_state', { p_collaborator: 'ready' }));
    expect(screen.queryByLabelText('Primeiro acesso (criar meu PIN)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Sem PIN' }));
    expect(await screen.findByLabelText('Primeiro acesso (criar meu PIN)')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Primeiro acesso (criar meu PIN)'));
    expect(screen.getByLabelText('Código de primeiro acesso')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Com PIN' }));
    await waitFor(() => expect(screen.queryByLabelText('Primeiro acesso (criar meu PIN)')).not.toBeInTheDocument());
  });
});
