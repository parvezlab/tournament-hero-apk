import { db, type Tournament, type Player, type Match } from '../db';

export const tournamentService = {
  async createTournament(tournament: Omit<Tournament, 'id' | 'createdAt' | 'status'>) {
    const now = Date.now();
    return await db.tournaments.add({
      ...tournament,
      status: 'draft',
      createdAt: now,
      lastUpdated: now,
      synced: false
    });
  },

  async getTournaments() {
    return await db.tournaments.orderBy('createdAt').reverse().toArray();
  },

  async getTournament(id: number) {
    return await db.tournaments.get(id);
  },

  async addPlayer(tournamentId: number, name: string, clubPlayerId?: number) {
    const existing = await db.players
      .where('tournamentId').equals(tournamentId)
      .and(p => p.name.toLowerCase() === name.toLowerCase())
      .first();
    
    if (existing) {
      throw new Error(`Player "${name}" is already in this tournament.`);
    }
    
    return await db.players.add({ tournamentId, name, clubPlayerId, lastUpdated: Date.now(), synced: false });
  },

  async addFromPreReg(tournamentId: number, preReg: any) {
    return await this.addPlayer(tournamentId, preReg.name, preReg.id);
  },

  async getPlayers(tournamentId: number) {
    return await db.players.where('tournamentId').equals(tournamentId).toArray();
  },

  async deletePlayer(id: number) {
    const player = await db.players.get(id);
    if (player?.synced) {
      await db.deletions.add({ targetId: id, collection: 'players', timestamp: Date.now() });
    }
    return await db.players.delete(id);
  },

  async deleteAllPlayers(tournamentId: number) {
    const players = await db.players.where('tournamentId').equals(tournamentId).toArray();
    for (const p of players) {
      if (p.synced) {
        await db.deletions.add({ targetId: p.id!, collection: 'players', timestamp: Date.now() });
      }
    }
    return await db.players.where('tournamentId').equals(tournamentId).delete();
  },

  async generateMatches(tournamentId: number) {
    const tournament = await this.getTournament(tournamentId);
    const players = await this.getPlayers(tournamentId);

    if (!tournament || players.length < 2) return;

    // Clear existing matches
    const existingMatches = await db.matches.where('tournamentId').equals(tournamentId).toArray();
    for (const m of existingMatches) {
      if (m.synced) {
        await db.deletions.add({ targetId: m.id!, collection: 'matches', timestamp: Date.now() });
      }
    }
    await db.matches.where('tournamentId').equals(tournamentId).delete();

    if (tournament.type === 'single_elimination') {
      await this.generateSingleElimination(tournamentId, players);
    } else if (tournament.type === 'american_doubles') {
      await this.generateAmericanDoubles(tournamentId, players);
    } else {
      await this.generateRoundRobin(tournamentId, players);
    }

    await db.tournaments.update(tournamentId, { status: 'active', lastUpdated: Date.now(), synced: false });
  },

  async resetMatches(tournamentId: number) {
    const existingMatches = await db.matches.where('tournamentId').equals(tournamentId).toArray();
    for (const m of existingMatches) {
      if (m.synced) {
        await db.deletions.add({ targetId: m.id!, collection: 'matches', timestamp: Date.now() });
      }
    }
    await db.matches.where('tournamentId').equals(tournamentId).delete();
    await db.tournaments.update(tournamentId, { status: 'draft', lastUpdated: Date.now(), synced: false });
  },

  async generateSingleElimination(tournamentId: number, players: Player[]) {
    const numPlayers = players.length;
    const rounds = Math.ceil(Math.log2(numPlayers));
    const bracketSize = Math.pow(2, rounds);
    
    const matchMap: { [key: string]: number } = {};

    // Create matches from final round back to first round to link them
    for (let r = rounds; r >= 1; r--) {
      const matchesInRound = Math.pow(2, rounds - r);
      for (let m = 0; m < matchesInRound; m++) {
        const nextMatchId = r < rounds ? matchMap[`${r + 1}-${Math.floor(m / 2)}`] : undefined;
        
        const id = await db.matches.add({
          tournamentId,
          player1Id: null,
          player2Id: null,
          score1: 0,
          score2: 0,
          winnerId: null,
          round: r,
          matchOrder: m,
          status: 'pending',
          nextMatchId,
          lastUpdated: Date.now(),
          synced: false
        });
        matchMap[`${r}-${m}`] = id as number;
      }
    }

    // Fill Round 1 with players
    // We use a specific seeding pattern to balance byes
    const shuffled = [...players].sort(() => Math.random() - 0.5);
    const round1Matches = Math.pow(2, rounds - 1);
    
    // Fill players into slots
    const slots = new Array(bracketSize).fill(null);
    for (let i = 0; i < shuffled.length; i++) {
      slots[i] = shuffled[i];
    }

    for (let m = 0; m < round1Matches; m++) {
      const matchId = matchMap[`1-${m}`];
      const p1 = slots[m * 2];
      const p2 = slots[m * 2 + 1];

      if (p1 && p2) {
        await db.matches.update(matchId, { player1Id: p1.id!, player2Id: p2.id!, lastUpdated: Date.now(), synced: false });
      } else if (p1) {
        await db.matches.update(matchId, { 
          player1Id: p1.id!, 
          player2Id: null, 
          winnerId: p1.id!, 
          status: 'completed',
          lastUpdated: Date.now(),
          synced: false
        });
        await this.advanceWinner(matchId, p1.id!);
      } else if (p2) {
        await db.matches.update(matchId, { 
          player1Id: null, 
          player2Id: p2.id!, 
          winnerId: p2.id!, 
          status: 'completed',
          lastUpdated: Date.now(),
          synced: false
        });
        await this.advanceWinner(matchId, p2.id!);
      } else {
        // Double bye - mark as completed with no winner
        await db.matches.update(matchId, { status: 'completed', lastUpdated: Date.now(), synced: false });
      }
    }
  },

  async advanceWinner(matchId: number, winnerId: number) {
    const match = await db.matches.get(matchId);
    if (!match || !match.nextMatchId) return;

    const nextMatch = await db.matches.get(match.nextMatchId);
    if (!nextMatch) return;

    const isPlayer1 = match.matchOrder % 2 === 0;
    
    if (isPlayer1) {
      await db.matches.update(match.nextMatchId, { player1Id: winnerId, lastUpdated: Date.now(), synced: false });
    } else {
      await db.matches.update(match.nextMatchId, { player2Id: winnerId, lastUpdated: Date.now(), synced: false });
    }
  },

  async generateRoundRobin(tournamentId: number, players: Player[]) {
    const shuffled = [...players].sort(() => Math.random() - 0.5);
    if (shuffled.length % 2 !== 0) {
      shuffled.push({ id: -1, tournamentId, name: 'BYE' });
    }

    const numPlayers = shuffled.length;
    const rounds = numPlayers - 1;
    const matchesPerRound = numPlayers / 2;

    for (let r = 0; r < rounds; r++) {
      for (let m = 0; m < matchesPerRound; m++) {
        const p1 = shuffled[m];
        const p2 = shuffled[numPlayers - 1 - m];

        if (p1.id !== -1 && p2.id !== -1) {
          await db.matches.add({
            tournamentId,
            player1Id: p1.id!,
            player2Id: p2.id!,
            score1: 0,
            score2: 0,
            winnerId: null,
            round: r + 1,
            matchOrder: m,
            status: 'pending',
            lastUpdated: Date.now(),
            synced: false
          });
        }
      }
      shuffled.splice(1, 0, shuffled.pop()!);
    }
  },

  async generateAmericanDoubles(tournamentId: number, players: Player[]) {
    const shuffled = [...players].sort(() => Math.random() - 0.5);
    const n = shuffled.length;
    if (n < 4) {
      throw new Error("American Doubles format requires at least 4 individual players.");
    }

    // Generate all unique pairs
    const pairs: { p1: Player; p2: Player; key: string }[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        pairs.push({
          p1: shuffled[i],
          p2: shuffled[j],
          key: `${shuffled[i].id}-${shuffled[j].id}`
        });
      }
    }

    // Pair up non-overlapping pairs into matches
    const matchesToCreate: { t1: [Player, Player]; t2: [Player, Player] }[] = [];
    const usedPairKeys = new Set<string>();

    for (let i = 0; i < pairs.length; i++) {
      const pair1 = pairs[i];
      if (usedPairKeys.has(pair1.key)) continue;

      let foundPair2Index = -1;
      for (let j = i + 1; j < pairs.length; j++) {
        const pair2 = pairs[j];
        if (usedPairKeys.has(pair2.key)) continue;

        const p1Ids = new Set([pair1.p1.id, pair1.p2.id]);
        if (!p1Ids.has(pair2.p1.id) && !p1Ids.has(pair2.p2.id)) {
          foundPair2Index = j;
          break;
        }
      }

      if (foundPair2Index !== -1) {
        const pair2 = pairs[foundPair2Index];
        usedPairKeys.add(pair1.key);
        usedPairKeys.add(pair2.key);

        matchesToCreate.push({
          t1: [pair1.p1, pair1.p2],
          t2: [pair2.p1, pair2.p2]
        });
      }
    }

    const matchesPerRound = Math.max(1, Math.floor(n / 4));

    for (let idx = 0; idx < matchesToCreate.length; idx++) {
      const m = matchesToCreate[idx];
      const currentRound = Math.floor(idx / matchesPerRound) + 1;

      await db.matches.add({
        tournamentId,
        player1Id: m.t1[0].id!,
        player1PartnerId: m.t1[1].id!,
        player2Id: m.t2[0].id!,
        player2PartnerId: m.t2[1].id!,
        score1: 0,
        score2: 0,
        winnerId: null,
        round: currentRound,
        matchOrder: idx,
        status: 'pending',
        lastUpdated: Date.now(),
        synced: false
      });
    }
  },

  async updateMatchScore(matchId: number, sets: { s1: number; s2: number }[], playedAt?: number) {
    const match = await db.matches.get(matchId);
    if (!match) return;

    const tournament = await db.tournaments.get(match.tournamentId);
    if (!tournament) return;

    // Calculate sets won by each player
    let score1 = 0;
    let score2 = 0;

    for (const set of sets) {
      if (set.s1 > set.s2) score1++;
      else if (set.s2 > set.s1) score2++;
    }

    let winnerId = null;
    const winThreshold = Math.ceil(tournament.bestOf / 2);

    if (score1 >= winThreshold) {
      winnerId = match.player1Id;
    } else if (score2 >= winThreshold) {
      winnerId = match.player2Id;
    }

    await db.matches.update(matchId, {
      score1,
      score2,
      sets,
      winnerId,
      status: winnerId ? 'completed' : 'pending',
      playedAt: playedAt || match.playedAt || Date.now(),
      lastUpdated: Date.now(),
      synced: false
    });

    if (winnerId) {
      await this.advanceWinner(matchId, winnerId);
    }
  },

  async forfeitMatch(matchId: number, winnerId: number) {
    const match = await db.matches.get(matchId);
    if (!match) return;

    const tournament = await db.tournaments.get(match.tournamentId);
    if (!tournament) return;

    const winThreshold = Math.ceil(tournament.bestOf / 2);
    const score1 = winnerId === match.player1Id ? winThreshold : 0;
    const score2 = winnerId === match.player2Id ? winThreshold : 0;

    await db.matches.update(matchId, {
      score1,
      score2,
      winnerId,
      status: 'completed',
      isForfeit: true,
      lastUpdated: Date.now(),
      synced: false
    });

    await this.advanceWinner(matchId, winnerId);
  },

  async getTournamentStats(tournamentId: number) {
    const tournament = await this.getTournament(tournamentId);
    const players = await this.getPlayers(tournamentId);
    const matches = await db.matches.where('tournamentId').equals(tournamentId).toArray();
    const completedMatches = matches.filter(m => m.status === 'completed');

    if (!tournament) return null;

    const playerStats = players.map(p => {
      const pMatches = completedMatches.filter(m => m.player1Id === p.id || m.player2Id === p.id);
      const wins = pMatches.filter(m => m.winnerId === p.id).length;
      const normalLosses = pMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && !m.isForfeit).length;
      const forfeitLosses = pMatches.filter(m => m.winnerId !== null && m.winnerId !== p.id && m.isForfeit).length;
      const draws = pMatches.filter(m => m.winnerId === null).length;
      const pointsFor = pMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score1 : m.score2), 0);
      const pointsAgainst = pMatches.reduce((acc, m) => acc + (m.player1Id === p.id ? m.score2 : m.score1), 0);
      
      // Advanced Stats
      // 1. Strength of Schedule (Average win rate of opponents)
      const opponentsIds = pMatches.map(m => m.player1Id === p.id ? m.player2Id : m.player1Id);
      const opponentWinRates = opponentsIds.map(oid => {
        if (oid === null) return 0;
        const oMatches = completedMatches.filter(m => m.player1Id === oid || m.player2Id === oid);
        if (oMatches.length === 0) return 0;
        const oWins = oMatches.filter(m => m.winnerId === oid).length;
        return oWins / oMatches.length;
      });
      const sos = opponentWinRates.length > 0 ? opponentWinRates.reduce((a, b) => a + b, 0) / opponentWinRates.length : 0;

      // 2. Clutch Factor (Wins in matches that went to the final set)
      const clutchMatches = pMatches.filter(m => (m.score1 + m.score2) === tournament.bestOf);
      const clutchWins = clutchMatches.filter(m => m.winnerId === p.id).length;
      const clutchFactor = clutchMatches.length > 0 ? (clutchWins / clutchMatches.length) * 100 : 0;

      // 3. Momentum (Current win streak)
      // Sort matches by round and matchOrder to find the sequence
      const sortedPMatches = [...pMatches].sort((a, b) => a.round - b.round || a.matchOrder - b.matchOrder);
      let streak = 0;
      for (let i = sortedPMatches.length - 1; i >= 0; i--) {
        if (sortedPMatches[i].winnerId === p.id) streak++;
        else break;
      }

      const pointMode = tournament.pointCalculationMode ?? 'fixed_match';
      const pWin = tournament.pointsPerWin ?? 2;
      const pLoss = tournament.pointsPerLoss ?? 1;
      const pDraw = tournament.pointsPerDraw ?? 0;
      const pForfeit = tournament.pointsPerForfeit ?? 0;
      const pSetWon = tournament.pointsPerSetWon ?? 1;
      const winBonus = tournament.winBonusPoints ?? 0;

      let score = 0;
      if (pointMode === 'sets_won') {
        score = (pointsFor * pSetWon) + (wins * winBonus) + (forfeitLosses * pForfeit);
      } else {
        score = (wins * pWin) + (normalLosses * pLoss) + (draws * pDraw) + (forfeitLosses * pForfeit);
      }

      return {
        id: p.id,
        name: p.name,
        played: pMatches.length,
        wins,
        losses: normalLosses + forfeitLosses,
        normalLosses,
        forfeitLosses,
        draws,
        winRate: pMatches.length > 0 ? (wins / pMatches.length) * 100 : 0,
        pointsFor,
        pointsAgainst,
        pointsDiff: pointsFor - pointsAgainst,
        score,
        sos: sos * 100, // Percentage
        clutchFactor,
        streak,
        dominance: pMatches.length > 0 ? (pointsFor - pointsAgainst) / pMatches.length : 0
      };
    });

    // Best Match (Highest total score)
    const bestMatch = [...completedMatches].sort((a, b) => (b.score1 + b.score2) - (a.score1 + a.score2))[0] || null;
    
    // Most Competitive Match (Closest score, then highest total score)
    const mostCompetitiveMatch = [...completedMatches].sort((a, b) => 
      Math.abs(a.score1 - a.score2) - Math.abs(b.score1 - b.score2) || 
      (b.score1 + b.score2) - (a.score1 + a.score2)
    )[0] || null;

    // Easiest Match (Largest score difference)
    const easiestMatch = [...completedMatches].sort((a, b) => 
      Math.abs(b.score1 - b.score2) - Math.abs(a.score1 - a.score2)
    )[0] || null;

    const totalPoints = completedMatches.reduce((acc, m) => acc + m.score1 + m.score2, 0);

    return {
      totalMatches: matches.length,
      completedMatches: completedMatches.length,
      totalPoints,
      bestMatch,
      mostCompetitiveMatch,
      easiestMatch,
      playerStats: playerStats.sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.score !== a.score) return b.score - a.score;
        if (b.pointsDiff !== a.pointsDiff) return b.pointsDiff - a.pointsDiff;
        
        // 1. Head-to-Head tie breaker
        const directMatches = matches.filter(m => 
          m.status === 'completed' && 
          ((m.player1Id === a.id && m.player2Id === b.id) || 
           (m.player1Id === b.id && m.player2Id === a.id))
        );
        let aH2HWins = 0;
        let bH2HWins = 0;
        directMatches.forEach(m => {
          if (m.winnerId === a.id) aH2HWins++;
          else if (m.winnerId === b.id) bH2HWins++;
        });
        if (bH2HWins !== aH2HWins) return bH2HWins - aH2HWins;

        // 2. Points For (More scored points is better)
        if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;

        // 3. Fewer Forfeits (Less forfeit losses is better)
        if (a.forfeitLosses !== b.forfeitLosses) return a.forfeitLosses - b.forfeitLosses;

        // 4. Alphabetical fallback
        return a.name.localeCompare(b.name);
      })
    };
  },

  // Pre-registered Players Helper
  async generateNextPlayerId(): Promise<string> {
    const all = await db.preRegisteredPlayers.toArray();
    const used = new Set<string>();
    let maxNumeric = 1000;

    for (const p of all) {
      if (p.playerId) {
        used.add(p.playerId.toUpperCase().trim());
        const match = p.playerId.match(/(?:PL-|#|ID-)?(\d+)/i);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNumeric && num < 1000000) {
            maxNumeric = num;
          }
        }
      }
    }

    let nextNum = maxNumeric + 1;
    while (used.has(`PL-${nextNum}`)) {
      nextNum++;
    }
    return `PL-${nextNum}`;
  },

  async addPreRegisteredPlayer(name: string, sport?: string, tagsOrGroup?: string[] | string, className?: string, photo?: string, dob?: string, customPlayerId?: string) {
    const existing = await db.preRegisteredPlayers
      .where('name').equalsIgnoreCase(name)
      .first();
    
    if (existing) {
      throw new Error(`Player "${name}" already exists in the club database.`);
    }

    let finalPlayerId = customPlayerId?.trim();
    if (finalPlayerId) {
      const existingWithId = await db.preRegisteredPlayers
        .where('playerId').equalsIgnoreCase(finalPlayerId)
        .first();
      if (existingWithId) {
        throw new Error(`Player ID "${finalPlayerId}" is already taken by "${existingWithId.name}".`);
      }
    } else {
      finalPlayerId = await this.generateNextPlayerId();
    }

    let parsedTags: string[] = [];
    if (Array.isArray(tagsOrGroup)) {
      parsedTags = tagsOrGroup.map(t => t.trim()).filter(Boolean);
    } else if (typeof tagsOrGroup === 'string' && tagsOrGroup.trim()) {
      parsedTags = tagsOrGroup.split(',').map(t => t.trim()).filter(Boolean);
    }
    
    const primaryGroup = parsedTags[0] || (typeof tagsOrGroup === 'string' ? tagsOrGroup.trim() : '') || undefined;
    
    return await db.preRegisteredPlayers.add({ 
      playerId: finalPlayerId,
      name, 
      sport, 
      group: primaryGroup,
      tags: parsedTags, 
      class: className?.trim(), 
      dob: dob?.trim() || undefined,
      photo, 
      lastUpdated: Date.now(),
      synced: false
    });
  },

  async bulkAddPlayers(tournamentId: number, players: { name: string, id?: number }[]) {
    for (const p of players) {
      try {
        await this.addPlayer(tournamentId, p.name, p.id);
      } catch (e) {
        // Skip duplicates
        console.warn(e);
      }
    }
  },

  async getPreRegisteredPlayers(sport?: string) {
    if (sport) {
      return await db.preRegisteredPlayers.where('sport').equals(sport).toArray();
    }
    return await db.preRegisteredPlayers.toArray();
  },

  async deletePreRegisteredPlayer(id: number) {
    const player = await db.preRegisteredPlayers.get(id);
    if (player?.synced) {
      await db.deletions.add({ targetId: id, collection: 'preRegisteredPlayers', timestamp: Date.now() });
    }
    return await db.preRegisteredPlayers.delete(id);
  },

  async updatePreRegisteredPlayer(id: number, data: { name: string, sport?: string, tags?: string[] | string, group?: string, class?: string, dob?: string, photo?: string, playerId?: string }) {
    let parsedTags: string[] = [];
    if (Array.isArray(data.tags)) {
      parsedTags = data.tags.map(t => t.trim()).filter(Boolean);
    } else if (typeof data.tags === 'string' && data.tags.trim()) {
      parsedTags = data.tags.split(',').map(t => t.trim()).filter(Boolean);
    } else if (data.group) {
      parsedTags = data.group.split(',').map(t => t.trim()).filter(Boolean);
    }

    const primaryGroup = parsedTags[0] || data.group || undefined;

    let finalPlayerId = data.playerId?.trim();
    if (finalPlayerId) {
      const existingWithId = await db.preRegisteredPlayers
        .where('playerId').equalsIgnoreCase(finalPlayerId)
        .first();
      if (existingWithId && existingWithId.id !== id) {
        throw new Error(`Player ID "${finalPlayerId}" is already taken by "${existingWithId.name}".`);
      }
    }

    await db.preRegisteredPlayers.update(id, { 
      playerId: finalPlayerId,
      name: data.name,
      sport: data.sport,
      group: primaryGroup,
      tags: parsedTags,
      class: data.class?.trim(),
      dob: data.dob?.trim() || undefined,
      photo: data.photo,
      lastUpdated: Date.now(), 
      synced: false 
    });
    
    // Cascading update to all linked players in active/draft tournaments
    const linkedPlayers = await db.players.where('clubPlayerId').equals(id).toArray();
    for (const p of linkedPlayers) {
      const tournament = await db.tournaments.get(p.tournamentId);
      if (tournament && tournament.status !== 'completed') {
        await db.players.update(p.id!, { 
          name: data.name, 
          lastUpdated: Date.now(), 
          synced: false 
        });
      }
    }
  },

  async deleteAllPreRegisteredPlayers() {
    const players = await db.preRegisteredPlayers.toArray();
    for (const p of players) {
      if (p.synced) {
        await db.deletions.add({ targetId: p.id!, collection: 'preRegisteredPlayers', timestamp: Date.now() });
      }
    }
    return await db.preRegisteredPlayers.clear();
  },

  async updateTournament(id: number, data: Partial<Tournament>) {
    return await db.tournaments.update(id, { ...data, lastUpdated: Date.now(), synced: false });
  },

  async deleteTournament(id: number) {
    const tournament = await db.tournaments.get(id);
    if (tournament?.synced) {
      await db.deletions.add({ targetId: id, collection: 'tournaments', timestamp: Date.now() });
    }
    await db.tournaments.delete(id);
    
    const players = await db.players.where('tournamentId').equals(id).toArray();
    for (const p of players) {
      if (p.synced) {
        await db.deletions.add({ targetId: p.id!, collection: 'players', timestamp: Date.now() });
      }
    }
    await db.players.where('tournamentId').equals(id).delete();

    const matches = await db.matches.where('tournamentId').equals(id).toArray();
    for (const m of matches) {
      if (m.synced) {
        await db.deletions.add({ targetId: m.id!, collection: 'matches', timestamp: Date.now() });
      }
    }
    await db.matches.where('tournamentId').equals(id).delete();

    const podiumImages = await db.podiumImages.where('tournamentId').equals(id).toArray();
    for (const pi of podiumImages) {
      if (pi.synced) {
        await db.deletions.add({ targetId: pi.id!, collection: 'podiumImages', timestamp: Date.now() });
      }
    }
    await db.podiumImages.where('tournamentId').equals(id).delete();
  },

  // Podium Images
  async getPodiumImages(tournamentId: number) {
    return await db.podiumImages.where('tournamentId').equals(tournamentId).toArray();
  },

  async savePodiumImage(tournamentId: number, playerId: number, image: string) {
    const existing = await db.podiumImages
      .where('tournamentId').equals(tournamentId)
      .and(pi => pi.playerId === playerId)
      .first();
    
    if (existing) {
      return await db.podiumImages.update(existing.id!, { image, lastUpdated: Date.now(), synced: false });
    } else {
      return await db.podiumImages.add({ tournamentId, playerId, image, lastUpdated: Date.now(), synced: false });
    }
  },

  async deletePodiumImage(tournamentId: number, playerId: number) {
    return await db.podiumImages
      .where('tournamentId').equals(tournamentId)
      .and(pi => pi.playerId === playerId)
      .delete();
  }
};
