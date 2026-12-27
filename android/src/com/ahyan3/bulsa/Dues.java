package com.ahyan3.bulsa;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;

/** Decides what a reminder says and when the next one fires. Plain Java, so it is unit tested. */
final class Dues {
    static final ZoneId MANILA = ZoneId.of("Asia/Manila");
    static final LocalTime REMIND_AT = LocalTime.of(9, 0);

    static final class Due {
        final LocalDate date;
        final long centavos;
        final String name;

        Due(LocalDate date, long centavos, String name) {
            this.date = date;
            this.centavos = centavos;
            this.name = name;
        }
    }

    static final class Message {
        final String title;
        final String text;

        Message(String title, String text) {
            this.title = title;
            this.text = text;
        }
    }

    private Dues() {}

    static ZonedDateTime nextReminder(ZonedDateTime now) {
        ZonedDateTime at = now.withZoneSameInstant(MANILA).with(REMIND_AT);
        return at.isAfter(now) ? at : at.plusDays(1);
    }

    static String peso(long centavos) {
        return String.format(Locale.ENGLISH, "₱%,d.%02d", centavos / 100, centavos % 100);
    }

    /** One reminder covering what is late, due today, and due in the next 3 days. Null when nothing is close. */
    static Message message(List<Due> dues, LocalDate today) {
        long late = 0, now = 0, tomorrow = 0, soon = 0;
        StringBuilder lines = new StringBuilder();
        for (Due d : dues) {
            long days = d.date.toEpochDay() - today.toEpochDay();
            if (days > 3) continue;
            String when;
            if (days < 0) {
                late += d.centavos;
                when = "late";
            } else if (days == 0) {
                now += d.centavos;
                when = "today";
            } else if (days == 1) {
                tomorrow += d.centavos;
                when = "tomorrow";
            } else {
                soon += d.centavos;
                when = "in " + days + " days";
            }
            if (lines.length() > 0) lines.append('\n');
            lines.append(d.name).append(": ").append(peso(d.centavos)).append(", ").append(when);
        }
        if (lines.length() == 0) return null;
        String title = now > 0 ? peso(now) + " due today"
                : tomorrow > 0 ? peso(tomorrow) + " due tomorrow"
                : late > 0 ? peso(late) + " late"
                : peso(soon) + " due soon";
        return new Message(title, lines.toString());
    }
}
