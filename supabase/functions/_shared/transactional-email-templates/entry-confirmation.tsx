/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'

import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Section,
  Text,
  Hr,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

const SITE_NAME = '5Liga'

interface EntryConfirmationProps {
  ticketNumber?: string
  gameweek?: string
  league?: string
  playerNames?: string[]
}

const EntryConfirmationEmail = ({
  ticketNumber = 'EPL-GW01-00001',
  gameweek = 'Gameweek 1',
  league = 'EPL',
  playerNames = ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'],
}: EntryConfirmationProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Entry confirmed — {ticketNumber}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>Entry Confirmed! ⚽</Heading>
        <Text style={text}>
          Your {SITE_NAME} entry for <strong>{league} {gameweek}</strong> has been submitted successfully.
        </Text>
        <Section style={ticketBox}>
          <Text style={ticketLabel}>Ticket Number</Text>
          <Text style={ticketValue}>{ticketNumber}</Text>
        </Section>
        <Hr style={hr} />
        <Text style={text}><strong>Your Squad:</strong></Text>
        {playerNames.map((name, i) => (
          <Text key={i} style={playerItem}>• {name}</Text>
        ))}
        <Hr style={hr} />
        <Text style={smallText}>
          ₦100 has been deducted from your wallet. Good luck!
        </Text>
        <Text style={footer}>
          — The {SITE_NAME} Team
        </Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: EntryConfirmationEmail,
  subject: (data: Record<string, any>) =>
    `Entry confirmed — ${data.ticketNumber ?? 'your ticket'}`,
  displayName: 'Entry confirmation',
  previewData: {
    ticketNumber: 'EPL-GW01-00042',
    gameweek: 'Gameweek 1',
    league: 'EPL',
    playerNames: ['M. Salah', 'E. Haaland', 'B. Saka', 'A. Onana', 'C. Palmer'],
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: 'Inter, Arial, sans-serif' }
const container = { padding: '20px 25px' }
const h1 = { fontSize: '22px', fontWeight: 'bold' as const, color: '#0D2B45', margin: '0 0 20px' }
const text = { fontSize: '14px', color: '#3A6080', lineHeight: '1.5', margin: '0 0 15px' }
const ticketBox = {
  backgroundColor: '#E5F0FA',
  borderRadius: '8px',
  padding: '16px 20px',
  margin: '0 0 20px',
  textAlign: 'center' as const,
}
const ticketLabel = { fontSize: '11px', color: '#3A6080', margin: '0 0 4px', textTransform: 'uppercase' as const, letterSpacing: '1px' }
const ticketValue = { fontSize: '20px', fontWeight: 'bold' as const, color: '#1A5A9A', margin: '0', fontFamily: 'Courier, monospace' }
const hr = { borderColor: '#C8DFF2', margin: '20px 0' }
const playerItem = { fontSize: '14px', color: '#0D2B45', margin: '0 0 4px', lineHeight: '1.6' }
const smallText = { fontSize: '12px', color: '#3A6080', margin: '0 0 20px' }
const footer = { fontSize: '12px', color: '#999999', margin: '30px 0 0' }
