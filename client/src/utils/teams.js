export const IPL_TEAMS = [
  {
    id: 'CSK',
    name: 'Chennai Super Kings',
    short: 'CSK',
    shortName: 'CSK',
    city: 'Chennai',
    homeVenue: 'MA Chidambaram Stadium, Chepauk, Chennai',
    color: '#FDB913',
    primaryColor: '#FDB913',
    secondaryColor: '#0081E8',
    textColor: '#000000',
    accentClass: 'border-yellow-500/40 bg-yellow-500/10 text-yellow-400'
  },
  {
    id: 'MI',
    name: 'Mumbai Indians',
    short: 'MI',
    shortName: 'MI',
    city: 'Mumbai',
    homeVenue: 'Wankhede Stadium, Mumbai',
    color: '#004BA0',
    primaryColor: '#004BA0',
    secondaryColor: '#D1AB3E',
    textColor: '#FFFFFF',
    accentClass: 'border-blue-500/40 bg-blue-500/10 text-blue-400'
  },
  {
    id: 'RCB',
    name: 'Royal Challengers Bengaluru',
    short: 'RCB',
    shortName: 'RCB',
    city: 'Bengaluru',
    homeVenue: 'M. Chinnaswamy Stadium, Bengaluru',
    color: '#EC1C24',
    primaryColor: '#EC1C24',
    secondaryColor: '#000000',
    textColor: '#FFFFFF',
    accentClass: 'border-red-500/40 bg-red-500/10 text-red-400'
  },
  {
    id: 'KKR',
    name: 'Kolkata Knight Riders',
    short: 'KKR',
    shortName: 'KKR',
    city: 'Kolkata',
    homeVenue: 'Eden Gardens, Kolkata',
    color: '#3A225D',
    primaryColor: '#3A225D',
    secondaryColor: '#F7D54E',
    textColor: '#FFFFFF',
    accentClass: 'border-purple-500/40 bg-purple-500/10 text-purple-400'
  },
  {
    id: 'DC',
    name: 'Delhi Capitals',
    short: 'DC',
    shortName: 'DC',
    city: 'Delhi',
    homeVenue: 'Arun Jaitley Stadium, Delhi',
    color: '#004C93',
    primaryColor: '#004C93',
    secondaryColor: '#DC0032',
    textColor: '#FFFFFF',
    accentClass: 'border-sky-500/40 bg-sky-500/10 text-sky-400'
  },
  {
    id: 'RR',
    name: 'Rajasthan Royals',
    short: 'RR',
    shortName: 'RR',
    city: 'Jaipur',
    homeVenue: 'Sawai Mansingh Stadium, Jaipur',
    color: '#EA1A85',
    primaryColor: '#EA1A85',
    secondaryColor: '#254AA5',
    textColor: '#FFFFFF',
    accentClass: 'border-pink-500/40 bg-pink-500/10 text-pink-400'
  },
  {
    id: 'GT',
    name: 'Gujarat Titans',
    short: 'GT',
    shortName: 'GT',
    city: 'Ahmedabad',
    homeVenue: 'Narendra Modi Stadium, Ahmedabad',
    color: '#BE9A56',
    primaryColor: '#1B2133',
    secondaryColor: '#BE9A56',
    textColor: '#FFFFFF',
    accentClass: 'border-amber-600/40 bg-amber-600/10 text-amber-300'
  },
  {
    id: 'LSG',
    name: 'Lucknow Super Giants',
    short: 'LSG',
    shortName: 'LSG',
    city: 'Lucknow',
    homeVenue: 'BRSABV Ekana Cricket Stadium, Lucknow',
    color: '#0057B8',
    primaryColor: '#0057B8',
    secondaryColor: '#F58220',
    textColor: '#FFFFFF',
    accentClass: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-400'
  },
  {
    id: 'SRH',
    name: 'Sunrisers Hyderabad',
    short: 'SRH',
    shortName: 'SRH',
    city: 'Hyderabad',
    homeVenue: 'Rajiv Gandhi International Stadium, Hyderabad',
    color: '#F26522',
    primaryColor: '#F26522',
    secondaryColor: '#000000',
    textColor: '#FFFFFF',
    accentClass: 'border-orange-500/40 bg-orange-500/10 text-orange-400'
  },
  {
    id: 'PBKS',
    name: 'Punjab Kings',
    short: 'PBKS',
    shortName: 'PBKS',
    city: 'New Chandigarh',
    homeVenue: 'Maharaja Yadavindra Singh Stadium, New Chandigarh',
    color: '#ED1B24',
    primaryColor: '#ED1B24',
    secondaryColor: '#A7A9AC',
    textColor: '#FFFFFF',
    accentClass: 'border-rose-500/40 bg-rose-500/10 text-rose-400'
  }
];

export const getTeamInfo = (teamIdentifier) => {
  if (!teamIdentifier) return {
    id: 'IPL',
    name: 'IPL Match',
    short: 'IPL',
    shortName: 'IPL',
    homeVenue: 'Wankhede Stadium, Mumbai',
    color: '#F59E0B',
    primaryColor: '#0284C7',
    secondaryColor: '#F59E0B',
    accentClass: 'border-slate-500/40 bg-slate-500/10 text-slate-300'
  };

  const clean = teamIdentifier.trim().toLowerCase();
  const match = IPL_TEAMS.find(
    t => t.short.toLowerCase() === clean || t.name.toLowerCase() === clean
  );

  if (match) return match;

  return {
    id: teamIdentifier.substring(0, 3).toUpperCase(),
    name: teamIdentifier,
    short: teamIdentifier.substring(0, 3).toUpperCase(),
    shortName: teamIdentifier.substring(0, 3).toUpperCase(),
    homeVenue: 'IPL Stadium',
    color: '#F59E0B',
    primaryColor: '#0284C7',
    secondaryColor: '#F59E0B',
    accentClass: 'border-slate-500/40 bg-slate-500/10 text-slate-300'
  };
};

export const getTeamData = getTeamInfo;

export const formatPoints = (amount) => {
  if (amount === undefined || amount === null || isNaN(amount)) return '0';
  return Number(amount).toLocaleString('en-IN');
};
