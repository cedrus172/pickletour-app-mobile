import TournamentConsoleShell from "@/components/tournament-console/TournamentConsoleShell";
import { withTournamentKey } from "@/components/tournaments/withTournamentKey";

function TournamentConsoleOperations() {
  return <TournamentConsoleShell section="operations" />;
}

// Link theo MÃ GIẢI (pickletour.vn/tournament/<mã>/…) mở bằng app: đổi mã thành id trước khi vào màn.
export default withTournamentKey(TournamentConsoleOperations);
