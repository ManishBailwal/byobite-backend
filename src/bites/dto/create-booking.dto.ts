import { IsInt, IsOptional, Min } from 'class-validator';

export class CreateBookingDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  guestCount?: number;
}