export type BeltRank =
  | 'WHITE' | 'ORANGE_8' | 'ORANGE_7' | 'BLUE_6' | 'BLUE_5'
  | 'YELLOW_4' | 'YELLOW_3' | 'GREEN_2' | 'GREEN_1'
  | 'BROWN_2' | 'BROWN_1'
  | 'BLACK_1' | 'BLACK_2' | 'BLACK_3' | 'BLACK_4' | 'BLACK_5';

export type TournamentType = 'LOCAL' | 'REGIONAL' | 'NATIONAL' | 'INTERNATIONAL' | 'WORLD';

export type DocumentType =
  | 'PHOTO' | 'WAIVER' | 'MEDICAL_CERTIFICATE' | 'ID_COPY'
  | 'FEDERATION_LICENSE' | 'GENERATED_REPORT' | 'OTHER';

export type AgeCategory = 'U8' | 'U10' | 'U12' | 'U14' | 'U16' | 'U18' | 'MEN' | 'WOMEN' | 'VETERAN' | 'SECOND_DIVISION' | 'U21' | 'SENIOR' | 'MASTER';

export type WeightCategory =
  | 'U20' | 'U25' | 'U30' | 'U35' | 'U40' | 'U45' | 'U50' | 'U55'
  | 'U60' | 'U65' | 'U70' | 'U75' | 'U80' | 'U85' | 'U90' | 'OVER90'
  | 'U48' | 'U53' | 'U58' | 'U63' | 'U70W' | 'OVER70W' | 'OPEN';

export type GuardianRelation = 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER';


export interface AthleteResponse {
  id: string;
  clubId?: string;
  revision: number;
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth: string;
  personalId?: string;
  gender?: string;
  programGroup?: string;
  phone?: string;
  email?: string;
  address?: string;
  weightKg?: number;
  beltRank?: BeltRank;
  clubJoinDate?: string;
  isActive: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  photoUrl?: string;
  photoFileId?: string;
  generalNotes?: string;
  isMinor: boolean;
  age: number;
  totalPaymentsUnpaid: number;
  createdAt: string;
  updatedAt: string;
}

export interface GuardianResponse {
  id: string;
  revision: number;
  fullName: string;
  relation?: GuardianRelation;
  phone?: string;
  email?: string;
  primaryContact: boolean;
}

export interface GuardianRequest {
  fullName: string;
  relation?: GuardianRelation;
  phone?: string;
  email?: string;
  primaryContact: boolean;
}

export interface GuardianUpdateRequest extends GuardianRequest {
  revision: number;
}

export interface PaymentResponse {
  id: string;
  athleteId: string;
  athleteFullName: string;
  payMonth: string;
  amount?: number;
  paid: boolean;
  paidAt?: string;
  note?: string;
  createdAt: string;
}

export interface DocumentResponse {
  id: string;
  title?: string;
  category?: string;
  revision: number;
  athleteId: string;
  documentType: DocumentType;
  campId?: string | null;
  tournamentId?: string | null;
  fileName: string;
  contentType?: string;
  fileSize?: number;
  expiresAt?: string;
  isExpired: boolean;
  isExpiringSoon: boolean;
  note?: string;
  uploadedAt?: string;
  downloadUrl: string;
}

export interface TournamentResponse {
  id: string;
  name: string;
  location?: string;
  tournamentDate: string;
  tournamentType: TournamentType;
  organizer?: string;
  preparationNotes?: string;
  postNotes?: string;
  totalEntries: number;
  attendedCount: number;
  createdAt: string;
}

export interface TournamentEntryResponse {
  revision?: number;
  id: string;
  tournamentId: string;
  tournamentName: string;
  tournamentDate?: string;
  athleteId: string;
  athleteFullName: string;
  weightCategory?: WeightCategory;
  ageCategory?: AgeCategory;
  attended: boolean;
  placement?: string;
  notesBefore?: string;
  notesDuring?: string;
  notesAfter?: string;
  createdAt: string;
}

export interface AthleteRegistrationRequest {
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth: string;
  personalId?: string;
  phone?: string;
  email?: string;
  address?: string;
  weightKg?: number;
  beltRank?: BeltRank;
  clubJoinDate?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  generalNotes?: string;
  guardians?: GuardianRequest[];
}

export interface AthleteUpdateRequest {
  revision: number;
  firstName: string;
  middleName: string;
  lastName: string;
  dateOfBirth: string;
  personalId: string;
  gender: string;
  programGroup: string;
  phone: string;
  email: string;
  address: string;
  clubJoinDate: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  generalNotes: string;
}

export interface PaymentMarkRequest {
  athleteId: string;
  payMonth: string;
  amount?: number;
  paid: boolean;
  note?: string;
}

export interface TournamentRequest {
  name: string;
  location?: string;
  tournamentDate: string;
  tournamentType: TournamentType;
  organizer?: string;
  preparationNotes?: string;
  postNotes?: string;
}

export interface TournamentEntryRequest {
  athleteId: string;
  weightCategory?: WeightCategory;
  ageCategory?: AgeCategory;
}

export interface TournamentEntryUpdateRequest {
  revision?: number;
  weightCategory?: WeightCategory;
  ageCategory?: AgeCategory;
  attended?: boolean;
  placement?: string;
  notesBefore?: string;
  notesDuring?: string;
  notesAfter?: string;
}
